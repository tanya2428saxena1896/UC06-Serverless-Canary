# Viva Questions & Answers – UC06 Serverless Canary

### 1. What is the goal of the UC06 Serverless Canary (FeedbackHub) project?
**Answer:** FeedbackHub is a serverless Student Feedback Management System built on AWS. It allows students/administrators to create, view, search, filter, update, delete, and analyze academic feedback while demonstrating safe progressive software delivery using **AWS CodeDeploy Canary Deployments** and **Amazon CloudWatch** automatic rollback.

---

### 2. Why did you choose a Serverless Architecture instead of EC2?
**Answer:**
- **Pay-per-use:** Student feedback traffic spikes around exam/semester periods and sits idle otherwise. Lambda, API Gateway, and DynamoDB (`PAY_PER_REQUEST`) scale automatically and cost nearly zero when idle.
- **Zero server management:** No OS patching, scaling groups, or runtime maintenance.
- **Built-in high availability:** AWS manages multi-AZ availability for API Gateway, Lambda, and DynamoDB.

---

### 3. Explain the flow of a request from the Frontend to DynamoDB.
**Answer:**
1. The user submits or edits feedback in `hello_world/frontend/index.html` (`script.js`).
2. When `USE_DEMO_DATA` is `false`, `script.js` sends an HTTPS `fetch` request (e.g., `POST /feedback`) to Amazon API Gateway (`Prod` stage).
3. API Gateway handles CORS preflight (`OPTIONS`) and proxies the request to AWS Lambda alias `PROD` (`HelloWorldFunction`).
4. `app.lambda_handler` validates fields and rating (`1..5`), calls `boto3` DynamoDB (`UC06-Feedback`), and returns a JSON response with CORS headers and `DecimalEncoder` formatting.

---

### 4. What is a Canary Deployment, and how is it configured in `template.yaml`?
**Answer:** A Canary deployment releases a new software version to a small percentage of users first to verify stability before rolling out to everyone.
In `template.yaml`:
- `AutoPublishAlias: PROD` publishes a numbered Lambda version and routes traffic through the `PROD` alias.
- `DeploymentPreference: Type: Canary10Percent5Minutes` instructs AWS CodeDeploy to route **10%** of traffic to the new version for **5 minutes**, while **90%** stays on the old stable version.
- `Alarms: - !Ref CanaryErrorAlarm` links a CloudWatch Alarm (`UC06-Canary-Lambda-Errors`) so if `Errors >= 1` within a 60-second period, CodeDeploy automatically aborts and rolls back 100% of traffic to the previous version.

---

### 5. What happens if the new Lambda version throws errors during the 5-minute canary window?
**Answer:** Lambda reports invocations errors to CloudWatch (`AWS/Lambda`, metric `Errors`). `CanaryErrorAlarm` triggers when `Sum >= 1` in a 60-second period. CodeDeploy detects the alarm state and immediately shifts the 10% canary traffic back to the previous stable Lambda version, preventing bad code from reaching the remaining 90% of users.

---

### 6. Why does `hello_world/app.py` use a custom `DecimalEncoder`?
**Answer:** Amazon DynamoDB stores numeric values (`N`) and `boto3`'s high-level `Table` resource deserializes them as Python `decimal.Decimal` objects (e.g., `Decimal('5')`). Standard `json.dumps()` raises `TypeError: Object of type Decimal is not JSON serializable`. `DecimalEncoder` converts `Decimal` values to `int` (when whole numbers) or `float` cleanly.

---

### 7. Why is DynamoDB pagination needed in `GET /feedback`?
**Answer:** A single DynamoDB `scan()` call returns at most **1 MB** of data per request. If the table exceeds 1 MB, DynamoDB returns a `LastEvaluatedKey`. Our `GET /feedback` handler loops with `ExclusiveStartKey=last_key` until `LastEvaluatedKey` is absent so no feedback records are silently truncated.

---

### 8. Why did you configure CORS in both `template.yaml` and `app.py`?
**Answer:** Browsers block cross-origin requests (such as Live Server on `localhost:5500` calling `*.execute-api.ap-south-1.amazonaws.com`) unless CORS headers are present.
- `Globals.Api.Cors` in `template.yaml` makes API Gateway respond properly to `OPTIONS` preflight requests.
- `CORS_HEADERS` in `app.py` ensures every Lambda response—including `400`, `404`, and `500` error responses—includes `Access-Control-Allow-Origin: *`.

---

### 9. What is the difference between Demo Mode and AWS Backend Mode in the frontend?
**Answer:** Controlled by `hello_world/frontend/config.js`:
- **Demo Mode (`USE_DEMO_DATA: true`):** Data is saved in browser `localStorage` (`uc06_feedback_data`), seeded with sample records so the full UI can be demonstrated offline.
- **AWS Backend Mode (`USE_DEMO_DATA: false` + valid `API_BASE_URL`):** `script.js` calls the deployed API Gateway REST endpoints for all 5 CRUD operations.

---

### 10. Why is live AWS deployment currently pending, and what is an SCP?
**Answer:** Deployment in AWS account `014132439469` (IAM user `uc06-deployer`) is blocked by an **AWS Organizations Service Control Policy (SCP)** (`p-b11y1btk`, Organization `o-4fi3l4b2fv`, Management Account `606880513892`), which explicitly denies `cloudformation:GetTemplate` and `s3:ListAllMyBuckets`.
An SCP is an organization-level guardrail that caps maximum permissions for member accounts—even overriding IAM administrator policies. It can only be modified or detached by the Organization Management Account administrator (`606880513892`).

---

### 11. What security practices are implemented in this project?
**Answer:**
- **Least Privilege IAM:** `DynamoDBCrudPolicy` scopes Lambda permissions strictly to `FeedbackTable` (`UC06-Feedback`).
- **XSS Prevention:** Frontend uses `escapeHTML()` when rendering feedback fields into HTML tables.
- **Input Validation:** Backend validates non-empty strings, JSON object payloads, and integer ratings strictly between `1` and `5`.
- **No Hardcoded Secrets:** Zero AWS credentials or keys exist in source code or `config.js`.
