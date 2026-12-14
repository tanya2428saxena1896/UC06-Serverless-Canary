# Testing Report – UC06 Serverless Canary

## 1. Testing Methodology

Testing was divided into **Local Verification** (executed offline without modifying AWS resources) and **AWS Cloud Integration Verification** (pending until the AWS Organizations SCP restriction is resolved).

### Local Verification Scope
1. **Python Syntax Validation:** Parsed `hello_world/app.py`, `tests/unit/test_handler.py`, and `tests/integration/test_api_gateway.py` using Python's `ast.parse`.
2. **Backend Unit Testing (`tests/unit/test_handler.py`):** Executed with `python -m unittest discover -s tests/unit -v` against `hello_world.app.lambda_handler` using `FakeFeedbackTable` (an in-memory DynamoDB Table double simulating `Decimal` storage and `LastEvaluatedKey` scan pagination).
3. **Sample Event Verification (`events/event.json`):** Executed `app.lambda_handler` directly with the `POST /feedback` sample payload.
4. **SAM Template Validation & Build:** Executed `sam validate -t template.yaml --lint` and `sam build --no-cached -t template.yaml --build-dir <temp-build-dir>` with Python 3.14 and SAM CLI 1.175.0.
5. **Frontend Static Integrity Check:** Verified all 21 DOM element IDs accessed via `getElement()` in `hello_world/frontend/script.js` exist in `hello_world/frontend/index.html`, and verified `hello_world/frontend/config.js` remains safely in Demo Mode (`USE_DEMO_DATA: true`, `API_BASE_URL: ""`).

---

## 2. Executed Tests & Observed Results

### 2.1 Python Syntax & Unit Tests (`unittest`)
- **Command:** `python -m unittest discover -s tests/unit -v` (with built `boto3` dependency on `PYTHONPATH`)
- **Result:** **9 / 9 PASSED** in `0.004s`

| Test Case | Coverage | Status |
| --- | --- | --- |
| `test_options_preflight` | `OPTIONS` preflight returns `200` + CORS headers | Pass |
| `test_create_feedback_success` | `POST /feedback` creates UUID item, trims strings, returns `201` + CORS | Pass |
| `test_create_feedback_invalid_ratings` | Rejects `0`, `6`, `-1`, `4.5`, `True`, `False`, `"abc"`, `""`, `None` (`400`) | Pass |
| `test_create_feedback_missing_or_blank_fields` | Rejects missing keys, whitespace strings, invalid JSON, non-object JSON (`400`) | Pass |
| `test_get_all_feedback_with_pagination_and_decimal` | Loops across 3+ `scan()` pages using `LastEvaluatedKey` and encodes `Decimal` ratings to `int` (`200`) | Pass |
| `test_get_feedback_by_id_and_not_found` | `GET /feedback/{id}` returns `200` for existing item and `404` for missing ID | Pass |
| `test_update_feedback_validation_and_success` | `PUT /feedback/{id}` validates rating `1..5`, rejects unknown-only fields, sets `updatedAt`, handles `404` | Pass |
| `test_delete_feedback_and_not_found` | `DELETE /feedback/{id}` deletes existing record (`200`) and returns `404` if missing | Pass |
| `test_dynamodb_client_error_returns_500` | Handles `botocore.exceptions.ClientError` cleanly with `500` + CORS headers | Pass |

### 2.2 Sample Event & Frontend DOM/Config Verification
- **`events/event.json` Invocation:** `POST /feedback` returned `201` for `studentId: "STU101"`.
- **Frontend DOM ID Check:** `21` referenced IDs in `hello_world/frontend/script.js` matched `hello_world/frontend/index.html` with `0` missing IDs.
- **Frontend Config Check:** Confirmed `USE_DEMO_DATA: true` and `API_BASE_URL: ""` are preserved.

### 2.3 AWS SAM Validation & Build
- `sam validate -t template.yaml --lint`: **Passed** (`template.yaml is a valid SAM Template`).
- `sam build --no-cached -t template.yaml --build-dir ...`: **Succeeded** (`runtime: python3.14`, `architecture: x86_64`, `HelloWorldFunction` built cleanly).
  - *Note:* Running `sam build` directly into `.aws-sam\build` inside the OneDrive folder hit Windows `[WinError 5] Access is denied` on `.aws-sam\build\HelloWorldFunction\boto3\data\cloudformation\2010-05-15` due to OneDrive/directory file locking; building with `--build-dir` outside OneDrive succeeded cleanly.

---

## 3. Pending / Not-Run Cloud Tests

The following tests **have NOT been executed** because AWS deployment is blocked by Service Control Policy `p-b11y1btk`:

| Test Area | Reason Not Executed | Prerequisite |
| --- | --- | --- |
| `tests/integration/test_api_gateway.py` | No deployed CloudFormation stack `UC06-Serverless-Canary` | Resolve SCP `p-b11y1btk` and run `sam deploy` |
| Live API Gateway + DynamoDB CRUD | No live API Gateway URL yet | Deploy stack to `ap-south-1` |
| CodeDeploy `Canary10Percent5Minutes` Traffic Shift | Requires live Lambda alias `PROD` updates in AWS | Deploy v1, then deploy v2 change |
| CloudWatch `CanaryErrorAlarm` Rollback Test | Requires live Lambda errors metric in CloudWatch | Trigger controlled error during canary window |
| Frontend AWS Backend Mode (`USE_DEMO_DATA: false`) | Requires verified `FeedbackApiBaseUrl` | Update `config.js` after live stack deployment |
