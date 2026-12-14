
import json
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from botocore.exceptions import ClientError

# Lazily initialized DynamoDB table handle (overridable in unit tests)
dynamodb = None
table = None

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
}


class DecimalEncoder(json.JSONEncoder):
    """Serialize DynamoDB Decimal values into standard JSON numbers."""

    def default(self, obj):
        if isinstance(obj, Decimal):
            return int(obj) if obj % 1 == 0 else float(obj)
        return super().default(obj)


def get_table():
    """Return the configured DynamoDB table resource."""
    global dynamodb, table
    if table is not None:
        return table

    if dynamodb is None:
        dynamodb = boto3.resource("dynamodb")

    table_name = os.environ.get("TABLE_NAME") or "UC06-Feedback"
    table = dynamodb.Table(table_name)
    return table


def response(status_code, body):
    """Build an API Gateway proxy response with JSON body and CORS headers."""
    return {
        "statusCode": status_code,
        "headers": dict(CORS_HEADERS),
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def parse_json_body(event):
    """Parse and validate that the API Gateway event body is a JSON object."""
    raw_body = event.get("body")
    if raw_body is None or raw_body == "":
        return {}
    if isinstance(raw_body, dict):
        return raw_body

    data = json.loads(raw_body)
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object")
    return data


def validate_required_text(value, field_name):
    """Ensure a field is a non-empty string after trimming whitespace."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field_name} is required and must be a non-empty string")
    return value.strip()


def validate_rating(value):
    """Ensure rating is an integer between 1 and 5 inclusive."""
    if isinstance(value, bool) or value is None:
        raise ValueError("rating must be an integer between 1 and 5")

    if isinstance(value, float):
        if not value.is_integer():
            raise ValueError("rating must be an integer between 1 and 5")
        rating = int(value)
    elif isinstance(value, int):
        rating = value
    elif isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            raise ValueError("rating must be an integer between 1 and 5")
        rating = int(stripped)
    else:
        raise ValueError("rating must be an integer between 1 and 5")

    if rating < 1 or rating > 5:
        raise ValueError("rating must be between 1 and 5")

    return rating


def lambda_handler(event, context):
    """Route API Gateway REST requests to DynamoDB CRUD operations."""
    try:
        method = (event.get("httpMethod") or "").upper()
        if not method:
            return response(400, {"message": "Missing HTTP method"})

        if method == "OPTIONS":
            return response(200, {"message": "OK"})

        path_parameters = event.get("pathParameters") or {}
        feedback_id = path_parameters.get("id")
        active_table = get_table()

        # CREATE FEEDBACK
        if method == "POST" and not feedback_id:
            data = parse_json_body(event)

            for required_field in ("studentId", "faculty", "subject", "rating"):
                if required_field not in data:
                    raise KeyError(required_field)

            comments = data.get("comments", "")
            if comments is None:
                comments = ""
            if not isinstance(comments, str):
                raise ValueError("comments must be a string")

            item = {
                "id": str(uuid.uuid4()),
                "studentId": validate_required_text(data["studentId"], "studentId"),
                "faculty": validate_required_text(data["faculty"], "faculty"),
                "subject": validate_required_text(data["subject"], "subject"),
                "rating": validate_rating(data["rating"]),
                "comments": comments.strip(),
                "createdAt": datetime.now(timezone.utc).isoformat(),
            }

            active_table.put_item(Item=item)
            return response(201, item)

        # GET ALL FEEDBACK (with DynamoDB pagination)
        elif method == "GET" and not feedback_id:
            items = []
            scan_kwargs = {}
            while True:
                result = active_table.scan(**scan_kwargs)
                items.extend(result.get("Items", []))
                last_key = result.get("LastEvaluatedKey")
                if not last_key:
                    break
                scan_kwargs["ExclusiveStartKey"] = last_key

            return response(200, items)

        # GET ONE FEEDBACK
        elif method == "GET" and feedback_id:
            result = active_table.get_item(Key={"id": feedback_id})
            item = result.get("Item")

            if not item:
                return response(404, {"message": "Feedback not found"})

            return response(200, item)

        # UPDATE FEEDBACK
        elif method == "PUT" and feedback_id:
            data = parse_json_body(event)

            result = active_table.get_item(Key={"id": feedback_id})
            item = result.get("Item")

            if not item:
                return response(404, {"message": "Feedback not found"})

            updates = {}
            if "faculty" in data:
                updates["faculty"] = validate_required_text(data["faculty"], "faculty")
            if "subject" in data:
                updates["subject"] = validate_required_text(data["subject"], "subject")
            if "rating" in data:
                updates["rating"] = validate_rating(data["rating"])
            if "comments" in data:
                if not isinstance(data["comments"], str):
                    raise ValueError("comments must be a string")
                updates["comments"] = data["comments"].strip()

            if not updates:
                return response(400, {"message": "No valid fields to update"})

            updates["updatedAt"] = datetime.now(timezone.utc).isoformat()
            item.update(updates)
            active_table.put_item(Item=item)
            return response(200, item)

        # DELETE FEEDBACK
        elif method == "DELETE" and feedback_id:
            result = active_table.get_item(Key={"id": feedback_id})

            if "Item" not in result:
                return response(404, {"message": "Feedback not found"})

            active_table.delete_item(Key={"id": feedback_id})
            return response(200, {"message": "Feedback deleted successfully"})

        return response(400, {"message": "Invalid request"})

    except KeyError as error:
        return response(400, {"message": f"Missing required field: {error.args[0]}"})

    except (ValueError, json.JSONDecodeError) as error:
        return response(400, {"message": str(error)})

    except ClientError as error:
        print(f"DYNAMODB ERROR: {error.response.get('Error', {}).get('Code', 'Unknown')}")
        return response(500, {"message": "Database error occurred"})

    except Exception as error:
        print(f"ERROR: {str(error)}")
        return response(500, {"message": "Internal server error"})
