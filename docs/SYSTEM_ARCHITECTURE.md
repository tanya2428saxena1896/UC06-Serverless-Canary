# System Architecture – UC06 Serverless Canary

## 1. High-Level Runtime Architecture

The UC06 Serverless Canary system follows a decoupled three-tier serverless design deployed across **AWS Multi-AZ managed services** in `ap-south-1` (no manual VPC/subnet provisioning required, as API Gateway, Lambda, DynamoDB, CodeDeploy, SNS, and CloudWatch operate across multiple Availability Zones by default):

1. **Presentation Tier (Frontend SPA):** Static HTML/CSS/JS running in the user's browser (`frontend/`), decoupled from the Lambda `CodeUri`. Operates in either `localStorage` Demo Mode or HTTP `fetch` AWS Backend Mode depending on `window.APP_CONFIG`.
2. **API & Compute Tier:** Explicit Amazon API Gateway (`FeedbackApi`, stage `Prod`, throttling 25 req/s, burst 50) routes RESTful HTTP requests to AWS Lambda (`UC06-FeedbackHub-${EnvironmentName}`, Python 3.14) via alias `PROD`.
3. **Data, Delivery & Observability Tier:** Amazon DynamoDB (`UC06-Feedback-${EnvironmentName}` with SSE & Point-in-Time Recovery) stores feedback items; AWS CodeDeploy runs a `PreTraffic` validation hook (`CodeDeployHook_UC06_PreTraffic_${EnvironmentName}`) and shifts traffic (`Canary10Percent5Minutes`); Amazon CloudWatch (`CanaryErrorAlarm`, `Api5xxErrorAlarm`, `FeedbackDashboard`), Amazon SNS (`AlertTopic`), and AWS X-Ray provide end-to-end observability and automatic rollback.

```mermaid
flowchart LR
    User["Student / Admin Browser\n(frontend/ SPA)"] -->|"Demo Mode"| LS["Browser localStorage\n(uc06_feedback_data)"]
    User -->|"AWS Mode (HTTPS JSON)"| APIGW

    subgraph AWS["AWS Cloud (ap-south-1 — Managed Multi-AZ Serverless)"]
        APIGW["Amazon API Gateway\n(FeedbackApi /Prod + Throttling + CORS)"] -->|"Invoke Alias: PROD"| Alias["Lambda Alias: PROD\n(CodeDeploy Canary 10% / 5m)"]
        PreHook["CodeDeploy PreTraffic Hook\n(CodeDeployHook_UC06_PreTraffic)"] -.->|"Smoke Test Before Shift"| V2
        Alias -->|"90% Stable"| V1["Lambda Version N"]
        Alias -->|"10% Canary (5 min)"| V2["Lambda Version N+1\n(Python 3.14, app.lambda_handler)"]
        V2 -->|"DynamoDBCrudPolicy"| DDB[("Amazon DynamoDB\nUC06-Feedback-env\nSSE + PITR")]
        V2 -->|"Errors & 14d JSON Logs"| CW["CloudWatch Alarms & Dashboard\n(Lambda Errors + API 5XX)"]
        APIGW -->|"5XXError & Latency"| CW
        CW -->|"Alarm -> Auto Rollback"| Alias
        CW -->|"AlarmActions / OKActions"| SNS["Amazon SNS\n(AlertTopic Email)"]
        APIGW -.->|"X-Ray Tracing"| XRay["AWS X-Ray"]
        V2 -.->|"X-Ray Tracing"| XRay
    end
```

---

## 2. Automated CI/CD & Canary Pipeline Architecture (`pipeline.yaml`)

```mermaid
flowchart LR
    GH["GitHub (main)"] -->|"CodeStarSourceConnection"| Src["Stage 1: Source"]
    Src -->|"SourceOutput (S3 SSE)"| Build["Stage 2: BuildAndTest\n(unittest + Bandit SAST + SAM lint/build/package)"]
    Build -->|"BuildOutput::packaged-template.yaml"| Deploy["Stage 3: DeployCanary\n(CloudFormation + CodeDeploy PreTraffic + Canary)"]
    Deploy -->|"Live Stack Outputs"| IntTest["Stage 4: PostDeployVerification\n(pytest full CRUD integration suite)"]
```

---

## 3. Component Architecture

### 3.1 Frontend Architecture (`frontend/`)
- **`index.html`:** Single-page shell with a fixed left navigation sidebar (`Dashboard`, `Submit Feedback`, `Manage Feedback`, `Analytics`), workspace sections (`.page-section.active`), edit modal (`#edit-modal`), and toast region (`#toast`).
- **`style.css`:** Responsive CSS layout with CSS custom properties, KPI cards, styled tables, modal overlay, and media queries (`<=1100px`, `<=700px`, `<=400px`).
- **`config.js`:** Exposes `window.APP_CONFIG` (`API_BASE_URL`, `USE_DEMO_DATA`, `APP_NAME`, `APP_VERSION`, `ENVIRONMENT`).
- **`script.js`:** Checks `USE_DEMO_DATA`, escapes rendered values with `escapeHTML()` to prevent XSS, allows optional `comments` (aligned with the backend), and wraps `fetch` calls across all 5 CRUD endpoints (`POST /feedback`, `GET /feedback`, `GET /feedback/{id}`, `PUT /feedback/{id}`, `DELETE /feedback/{id}`).

### 3.2 Backend Architecture (`hello_world/app.py`)
- **Runtime:** Python 3.14 (`x86_64`), 10-second timeout, JSON logging (`LogFormat: JSON`, 14-day retention in `FeedbackLogGroup`), active X-Ray tracing (`Tracing: Active`).
- **Lazy Table Initialization (`get_table()`):** Reads `TABLE_NAME` (`!Ref FeedbackTable`) and creates the `boto3` DynamoDB Table handle on demand while permitting test-time dependency injection (`app.table`).
- **Request Routing (`lambda_handler`):**
  - `OPTIONS` → `200 OK` with CORS headers.
  - `POST /feedback` → Validates required fields (`studentId`, `faculty`, `subject`) and integer rating (`1..5`), generates UUID `id` and UTC ISO-8601 `createdAt`, writes with `put_item`, returns `201`.
  - `GET /feedback` → Scans table across all pages (`LastEvaluatedKey` / `ExclusiveStartKey`), returns `200` array.
  - `GET /feedback/{id}` → Fetches single item via `get_item`, returns `200` or `404`.
  - `PUT /feedback/{id}` → Validates updatable fields (`faculty`, `subject`, `rating`, `comments`), appends `updatedAt`, updates item, returns `200` or `404`.
  - `DELETE /feedback/{id}` → Verifies existence, deletes via `delete_item`, returns `200` or `404`.
- **`DecimalEncoder`:** Converts DynamoDB `Decimal` numbers back to JSON `int`/`float`.

### 3.3 CodeDeploy PreTraffic Hook (`hooks/pre_traffic.py`)
- Named `CodeDeployHook_UC06_PreTraffic_${EnvironmentName}` to satisfy SAM's `AWSCodeDeployRoleForLambda` invocation permissions.
- Queries `lambda:list_versions_by_function` for the highest published numeric version, invokes a `GET /feedback` smoke event against that version, and reports `Succeeded` or `Failed` via `codedeploy:put_lifecycle_event_hook_execution_status` **before** any traffic shifts to the canary.

---

## 4. DynamoDB Schema (`UC06-Feedback-${EnvironmentName}`)

| Property | Value |
| --- | --- |
| Resource Logical ID | `FeedbackTable` |
| Table Name | `UC06-Feedback-${EnvironmentName}` |
| Billing Mode | `PAY_PER_REQUEST` (On-Demand) |
| Encryption & Recovery | Server-Side Encryption (`SSEEnabled: true`) & Point-in-Time Recovery (`PointInTimeRecoveryEnabled: true`) |
| Partition Key | `id` (`S` – String, `KeyType: HASH`) |

| Attribute | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | String (`S`) | Yes (PK) | UUID v4 generated by backend on `POST` |
| `studentId` | String (`S`) | Yes | Trimmed non-empty student identifier |
| `faculty` | String (`S`) | Yes | Trimmed non-empty faculty name |
| `subject` | String (`S`) | Yes | Trimmed non-empty subject name |
| `rating` | Number (`N`) | Yes | Integer from `1` to `5` |
| `comments` | String (`S`) | Optional (defaults `""`) | Feedback comments |
| `createdAt` | String (`S`) | Yes | UTC ISO-8601 creation timestamp |
| `updatedAt` | String (`S`) | On `PUT` | UTC ISO-8601 last-update timestamp |

---

## 5. Architecture Design Trade-Offs

| Decision | Chosen Option | Alternative Considered | Rationale |
|---|---|---|---|
| **API Gateway Type** | REST API (`AWS::Serverless::Api`) | HTTP API (`HttpApi`) | REST API provides native SAM `Cors`, stage throttling `MethodSettings` (`25 req/s`, burst `50`), X-Ray tracing, and future API Key / Usage Plan support aligned with SAA-C03. |
| **Deployment Strategy** | `Canary10Percent5Minutes` + `PreTraffic` hook | `AllAtOnce` / `Linear10PercentEvery1Minute` | `PreTraffic` blocks broken code at 0% traffic; `Canary10Percent5Minutes` limits blast radius to 10% for a clear 5-minute observation window before 100% cutover. |
| **DynamoDB Capacity** | `PAY_PER_REQUEST` (On-Demand) | Provisioned RCU/WCU | Student feedback peaks at semester end and sits idle otherwise; on-demand avoids paying for idle provisioned capacity. |
| **List Endpoint Access** | Paginated `scan()` (`LastEvaluatedKey`) | DynamoDB GSI `Query` | Acceptable for academic department scale; GSIs on `subject`/`createdAt` can replace `Scan` for high-volume workloads. |
| **Frontend Separation** | Root `frontend/` outside `hello_world/` | Nested inside `hello_world/frontend/` | Keeps Lambda deployment zip small and pure Python, enabling independent S3/CloudFront static hosting. |

---

## 6. Parameterisation & Environment Parity (`template.yaml`)

| Parameter | Default | Purpose |
|---|---|---|
| `EnvironmentName` | `prod` | Suffixes table, API, Lambda, log groups, SNS topic, alarms, and dashboard (`dev` / `staging` / `prod`) |
| `CanaryDeploymentType` | `Canary10Percent5Minutes` | Allows `AllAtOnce` in `dev` and `Canary10Percent5Minutes` in `prod` |
| `AllowedOrigin` | `*` | Restricts CORS `Access-Control-Allow-Origin` in production |
| `AlertEmail` | `""` | Conditionally creates an SNS email subscription when provided |

---

## 7. AWS Well-Architected Framework Mapping

| Pillar | Implementation in UC06 Serverless Canary |
| --- | --- |
| **Operational Excellence** | Full IaC (`template.yaml`, `pipeline.yaml`), 4-stage CI/CD with `PreTraffic` + `PostDeployVerification`, JSON logs with 14-day retention, and 4-widget `FeedbackDashboard` |
| **Security** | Least-privilege `DynamoDBCrudPolicy`, scoped `CloudFormationDeployRole` with `iam:PassedToService` conditions, `Bandit` SAST scan in `buildspec.yml`, encrypted S3/DynamoDB (`SSE` + `PITR`), zero hard-coded credentials, frontend `escapeHTML()` |
| **Reliability** | Multi-AZ serverless managed services, `PreTraffic` smoke check, `Canary10Percent5Minutes` progressive rollout, automatic rollback on `CanaryErrorAlarm`, SNS alert notifications |
| **Performance Efficiency** | Auto-scaling Lambda & DynamoDB `PAY_PER_REQUEST`, API Gateway burst/rate throttling, paginated `scan()` |
| **Cost Optimization** | Pay-per-use serverless compute, Free Tier alignment, 14-day CloudWatch log retention, `Project`/`UseCase`/`Environment` tags, `sam delete` cleanup |
| **Sustainability** | Zero idle EC2 capacity; compute executes only per feedback API invocation |
