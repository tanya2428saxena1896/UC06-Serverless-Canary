import json
import unittest
from decimal import Decimal

from botocore.exceptions import ClientError

from hello_world import app


class FakeFeedbackTable:
    """In-memory DynamoDB Table double supporting CRUD and scan pagination."""

    def __init__(self, page_size=None):
        self.items = {}
        self.page_size = page_size
        self.scan_calls = 0

    def put_item(self, Item):
        stored = dict(Item)
        if isinstance(stored.get("rating"), int):
            stored["rating"] = Decimal(str(stored["rating"]))
        self.items[stored["id"]] = stored
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def get_item(self, Key):
        item = self.items.get(Key["id"])
        return {"Item": dict(item)} if item else {}

    def delete_item(self, Key):
        self.items.pop(Key["id"], None)
        return {"ResponseMetadata": {"HTTPStatusCode": 200}}

    def scan(self, **kwargs):
        self.scan_calls += 1
        all_items = [dict(v) for v in self.items.values()]
        if not self.page_size:
            return {"Items": all_items}

        start_idx = 0
        if "ExclusiveStartKey" in kwargs:
            start_idx = kwargs["ExclusiveStartKey"]["index"]

        end_idx = start_idx + self.page_size
        page = all_items[start_idx:end_idx]
        result = {"Items": page}
        if end_idx < len(all_items):
            result["LastEvaluatedKey"] = {"index": end_idx}
        return result


def make_event(method, path_id=None, body=None):
    """Build a minimal API Gateway REST proxy event."""
    return {
        "httpMethod": method,
        "pathParameters": {"id": path_id} if path_id else None,
        "body": json.dumps(body) if isinstance(body, (dict, list)) else body,
    }


class TestFeedbackHandler(unittest.TestCase):
    def setUp(self):
        self.fake_table = FakeFeedbackTable()
        self.previous_table = app.table
        app.table = self.fake_table

    def tearDown(self):
        app.table = self.previous_table

    def _assert_cors(self, res):
        headers = res["headers"]
        self.assertEqual(headers["Access-Control-Allow-Origin"], "*")
        self.assertIn("GET", headers["Access-Control-Allow-Methods"])
        self.assertIn("POST", headers["Access-Control-Allow-Methods"])
        self.assertIn("PUT", headers["Access-Control-Allow-Methods"])
        self.assertIn("DELETE", headers["Access-Control-Allow-Methods"])
        self.assertIn("Content-Type", headers["Access-Control-Allow-Headers"])

    def test_options_preflight(self):
        res = app.lambda_handler(make_event("OPTIONS"), None)
        self.assertEqual(res["statusCode"], 200)
        self._assert_cors(res)

    def test_create_feedback_success(self):
        payload = {
            "studentId": " STU101 ",
            "faculty": " Dr. Sharma ",
            "subject": " Cloud Computing ",
            "rating": 5,
            "comments": " Great lectures ",
        }
        res = app.lambda_handler(make_event("POST", body=payload), None)
        self.assertEqual(res["statusCode"], 201)
        self._assert_cors(res)

        data = json.loads(res["body"])
        self.assertIn("id", data)
        self.assertEqual(data["studentId"], "STU101")
        self.assertEqual(data["faculty"], "Dr. Sharma")
        self.assertEqual(data["subject"], "Cloud Computing")
        self.assertEqual(data["rating"], 5)
        self.assertEqual(data["comments"], "Great lectures")
        self.assertIn("createdAt", data)

    def test_create_feedback_invalid_ratings(self):
        for bad_rating in (0, 6, -1, 4.5, True, False, "abc", "", None):
            payload = {
                "studentId": "STU101",
                "faculty": "Dr. Sharma",
                "subject": "DBMS",
                "rating": bad_rating,
            }
            res = app.lambda_handler(make_event("POST", body=payload), None)
            self.assertEqual(res["statusCode"], 400, f"Failed for rating={bad_rating!r}")

    def test_create_feedback_missing_or_blank_fields(self):
        res_missing = app.lambda_handler(
            make_event("POST", body={"studentId": "STU101"}), None
        )
        self.assertEqual(res_missing["statusCode"], 400)

        res_blank = app.lambda_handler(
            make_event(
                "POST",
                body={
                    "studentId": "   ",
                    "faculty": "Dr. A",
                    "subject": "OS",
                    "rating": 4,
                },
            ),
            None,
        )
        self.assertEqual(res_blank["statusCode"], 400)

        res_bad_json = app.lambda_handler(make_event("POST", body="{bad json"), None)
        self.assertEqual(res_bad_json["statusCode"], 400)

        res_non_object = app.lambda_handler(make_event("POST", body=[1, 2, 3]), None)
        self.assertEqual(res_non_object["statusCode"], 400)

    def test_get_all_feedback_with_pagination_and_decimal(self):
        self.fake_table.page_size = 2
        for idx in range(5):
            app.lambda_handler(
                make_event(
                    "POST",
                    body={
                        "studentId": f"STU00{idx}",
                        "faculty": "Prof. Rao",
                        "subject": "Networks",
                        "rating": (idx % 5) + 1,
                        "comments": f"Note {idx}",
                    },
                ),
                None,
            )

        res = app.lambda_handler(make_event("GET"), None)
        self.assertEqual(res["statusCode"], 200)
        self._assert_cors(res)
        items = json.loads(res["body"])
        self.assertEqual(len(items), 5)
        self.assertGreaterEqual(self.fake_table.scan_calls, 3)
        self.assertTrue(all(isinstance(item["rating"], int) for item in items))

    def test_get_feedback_by_id_and_not_found(self):
        create_res = app.lambda_handler(
            make_event(
                "POST",
                body={
                    "studentId": "STU202",
                    "faculty": "Prof. Verma",
                    "subject": "AI",
                    "rating": 4,
                    "comments": "Helpful",
                },
            ),
            None,
        )
        created = json.loads(create_res["body"])

        get_res = app.lambda_handler(make_event("GET", path_id=created["id"]), None)
        self.assertEqual(get_res["statusCode"], 200)
        fetched = json.loads(get_res["body"])
        self.assertEqual(fetched["id"], created["id"])
        self.assertEqual(fetched["rating"], 4)

        missing_res = app.lambda_handler(make_event("GET", path_id="non-existent"), None)
        self.assertEqual(missing_res["statusCode"], 404)

    def test_update_feedback_validation_and_success(self):
        create_res = app.lambda_handler(
            make_event(
                "POST",
                body={
                    "studentId": "STU303",
                    "faculty": "Dr. Singh",
                    "subject": "OS",
                    "rating": 3,
                    "comments": "Good",
                },
            ),
            None,
        )
        created = json.loads(create_res["body"])

        bad_rating = app.lambda_handler(
            make_event("PUT", path_id=created["id"], body={"rating": 9}), None
        )
        self.assertEqual(bad_rating["statusCode"], 400)

        no_fields = app.lambda_handler(
            make_event("PUT", path_id=created["id"], body={"unknown": "x"}), None
        )
        self.assertEqual(no_fields["statusCode"], 400)

        update_res = app.lambda_handler(
            make_event(
                "PUT",
                path_id=created["id"],
                body={"rating": 5, "comments": "Much better now"},
            ),
            None,
        )
        self.assertEqual(update_res["statusCode"], 200)
        updated = json.loads(update_res["body"])
        self.assertEqual(updated["rating"], 5)
        self.assertEqual(updated["comments"], "Much better now")
        self.assertIn("updatedAt", updated)

        missing = app.lambda_handler(
            make_event("PUT", path_id="missing-id", body={"rating": 4}), None
        )
        self.assertEqual(missing["statusCode"], 404)

    def test_delete_feedback_and_not_found(self):
        create_res = app.lambda_handler(
            make_event(
                "POST",
                body={
                    "studentId": "STU404",
                    "faculty": "Dr. Patel",
                    "subject": "Security",
                    "rating": 4,
                },
            ),
            None,
        )
        created = json.loads(create_res["body"])

        del_res = app.lambda_handler(make_event("DELETE", path_id=created["id"]), None)
        self.assertEqual(del_res["statusCode"], 200)
        self.assertEqual(
            json.loads(del_res["body"])["message"], "Feedback deleted successfully"
        )

        del_again = app.lambda_handler(make_event("DELETE", path_id=created["id"]), None)
        self.assertEqual(del_again["statusCode"], 404)

    def test_dynamodb_client_error_returns_500(self):
        class FailingTable:
            def scan(self, **kwargs):
                raise ClientError(
                    {"Error": {"Code": "ProvisionedThroughputExceededException", "Message": "Throttle"}},
                    "Scan",
                )

        app.table = FailingTable()
        res = app.lambda_handler(make_event("GET"), None)
        self.assertEqual(res["statusCode"], 500)
        self._assert_cors(res)


if __name__ == "__main__":
    unittest.main()
