# API Documentation – FeedbackHub REST API

- **Base URL (after AWS deployment):** `https://<api-id>.execute-api.ap-south-1.amazonaws.com/Prod` *(available from CloudFormation output `FeedbackApiBaseUrl` once deployed)*
- **Content Type:** `application/json`
- **CORS Enabled:** `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: GET,POST,PUT,DELETE,OPTIONS`, `Access-Control-Allow-Headers: Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token`

---

## Endpoints Overview

| Method | Path | Purpose | Success Code |
| --- | --- | --- | --- |
| `POST` | `/feedback` | Create a new feedback record | `201 Created` |
| `GET` | `/feedback` | Retrieve all feedback records (paginated scan) | `200 OK` |
| `GET` | `/feedback/{id}` | Retrieve a single feedback record by ID | `200 OK` |
| `PUT` | `/feedback/{id}` | Update an existing feedback record | `200 OK` |
| `DELETE` | `/feedback/{id}` | Delete a feedback record by ID | `200 OK` |
| `OPTIONS` | `/feedback`, `/feedback/{id}` | CORS preflight | `200 OK` |

---

## 1. Create Feedback (`POST /feedback`)

Creates a new feedback record with a server-generated UUID `id` and UTC `createdAt` timestamp.

### Request Body
```json
{
  "studentId": "STU101",
  "faculty": "Dr. Sharma",
  "subject": "Cloud Computing",
  "rating": 5,
  "comments": "Clear explanation of serverless architecture."
}
```

### Validation Rules
- `studentId`: Required, non-empty string (trimmed).
- `faculty`: Required, non-empty string (trimmed).
- `subject`: Required, non-empty string (trimmed).
- `rating`: Required integer between `1` and `5` inclusive (booleans, floats with decimals, and out-of-range values are rejected).
- `comments`: Optional string (trimmed, defaults to `""`).

### Responses
- **`201 Created`:**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "studentId": "STU101",
  "faculty": "Dr. Sharma",
  "subject": "Cloud Computing",
  "rating": 5,
  "comments": "Clear explanation of serverless architecture.",
  "createdAt": "2026-12-13T16:00:00+00:00"
}
```
- **`400 Bad Request`:** Missing required field, invalid JSON, non-object body, empty text field, or invalid rating.

---

## 2. Get All Feedback (`GET /feedback`)

Scans the `UC06-Feedback` DynamoDB table across all pages (`LastEvaluatedKey` / `ExclusiveStartKey`) and returns all items as a JSON array.

### Responses
- **`200 OK`:**
```json
[
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "studentId": "STU101",
    "faculty": "Dr. Sharma",
    "subject": "Cloud Computing",
    "rating": 5,
    "comments": "Clear explanation of serverless architecture.",
    "createdAt": "2026-12-13T16:00:00+00:00"
  }
]
```

---

## 3. Get Feedback by ID (`GET /feedback/{id}`)

Fetches a single feedback record by its partition key `id`.

### Path Parameters
- `id` (string, required): Feedback UUID.

### Responses
- **`200 OK`:** JSON feedback object.
- **`404 Not Found`:**
```json
{
  "message": "Feedback not found"
}
```

---

## 4. Update Feedback (`PUT /feedback/{id}`)

Updates one or more allowed fields (`faculty`, `subject`, `rating`, `comments`) of an existing feedback record and sets `updatedAt`.

### Path Parameters
- `id` (string, required): Feedback UUID.

### Request Body (at least one allowed field required)
```json
{
  "faculty": "Dr. Sharma",
  "subject": "Cloud Computing",
  "rating": 4,
  "comments": "Updated review after lab session."
}
```

### Responses
- **`200 OK`:** Updated JSON feedback object including `updatedAt`.
- **`400 Bad Request`:** No valid fields provided, invalid JSON, blank `faculty`/`subject`, or `rating` outside `1..5`.
- **`404 Not Found`:** `{"message": "Feedback not found"}`.

---

## 5. Delete Feedback (`DELETE /feedback/{id}`)

Deletes an existing feedback record by `id`.

### Path Parameters
- `id` (string, required): Feedback UUID.

### Responses
- **`200 OK`:**
```json
{
  "message": "Feedback deleted successfully"
}
```
- **`404 Not Found`:** `{"message": "Feedback not found"}`.

---

## 6. Common Error Responses

| Status Code | Cause | Example Body |
| --- | --- | --- |
| `400` | Validation or malformed request error | `{"message": "rating must be between 1 and 5"}` |
| `404` | Feedback ID does not exist | `{"message": "Feedback not found"}` |
| `500` | DynamoDB `ClientError` or unexpected error | `{"message": "Database error occurred"}` or `{"message": "Internal server error"}` |
