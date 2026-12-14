# Project Report – UC06 Serverless Canary (FeedbackHub)

## 1. Project Introduction

**UC06 Serverless Canary – Student Feedback Management System (FeedbackHub)** is a cloud-native web application designed for academic institutions to collect, review, update, filter, and analyze student feedback on courses and faculty. Rather than provisioning and maintaining always-on virtual machines, the backend is modeled using an event-driven **AWS Serverless Architecture** defined in Infrastructure as Code (`template.yaml`) and deployed safely using **Canary Releases** (`Canary10Percent5Minutes`) backed by **Amazon CloudWatch** error alarms.

The frontend provides an interactive management dashboard (`hello_world/frontend/index.html`) supporting both **Demo Mode** (browser `localStorage`) for offline demonstration and **AWS Backend Mode** (REST API via `hello_world/frontend/config.js`).

---

## 2. Problem Statement

Traditional feedback portals deployed on static or monolithic servers suffer from:
1. **Idle Resource Costs:** Academic feedback peaks at specific periods (mid-semester/end-semester) and remains low at other times, wasting compute costs on always-on servers.
2. **Risky Releases:** Pushing new backend code directly to 100% of users can cause widespread outages if an unhandled bug or runtime issue slips into production.
3. **Lack of Structured Analytics:** Manual or spreadsheet-based feedback makes real-time rating averages, subject distribution, and record updates slow and error-prone.

---

## 3. Objectives

1. Build a responsive, single-page Student Feedback Management dashboard (**FeedbackHub**) supporting create, read, search/filter, update, delete, and analytics views.
2. Implement a Python REST API backend (`hello_world/app.py`) supporting all five CRUD operations (`POST`, `GET` all, `GET` by ID, `PUT`, `DELETE`) with strict input validation (`rating` 1–5), DynamoDB pagination, and CORS support.
3. Define the entire cloud stack declaratively in AWS SAM (`template.yaml`) using DynamoDB on-demand billing (`PAY_PER_REQUEST`), API Gateway, Lambda (`python3.14`), and X-Ray tracing.
4. Configure safe progressive delivery using **AWS CodeDeploy Canary Deployment** (`Canary10Percent5Minutes`) paired with an automatic **CloudWatch Alarm** (`CanaryErrorAlarm`) for rollback on Lambda errors.
5. Verify all local components thoroughly through automated unit tests, SAM validation, and SAM builds, while documenting the AWS Organizations SCP deployment restriction transparently.

---

## 4. Technology Stack

| Layer | Technology / Service | Purpose |
| --- | --- | --- |
| Frontend UI | HTML5, CSS3, Vanilla JavaScript | Responsive dashboard, forms, filters, modal edit, toast alerts, analytics bars |
| Local Demo Storage | Browser `localStorage` | Offline CRUD persistence (`uc06_feedback_data`) when `USE_DEMO_DATA: true` |
| Backend Runtime | Python 3.14 (`hello_world/app.py`) | Lambda business logic, validation, JSON/Decimal encoding, CORS |
| AWS SDK | `boto3` | DynamoDB Table operations (`put_item`, `scan`, `get_item`, `delete_item`) |
| API Layer | Amazon API Gateway (REST API) | Exposes `/feedback` and `/feedback/{id}` with CORS and tracing |
| Compute | AWS Lambda (`HelloWorldFunction`, `x86_64`) | Executes serverless CRUD handler with `PROD` alias |
| Database | Amazon DynamoDB (`UC06-Feedback`) | NoSQL key-value store with partition key `id` (`S`) and `PAY_PER_REQUEST` |
| Progressive Delivery | AWS CodeDeploy (`Canary10Percent5Minutes`) | Shifts 10% traffic to new Lambda version for 5 minutes before full cutover |
| Monitoring & Tracing | Amazon CloudWatch & AWS X-Ray | Error alarm (`UC06-Canary-Lambda-Errors`), JSON logs, distributed tracing |
| IaC & Tooling | AWS SAM (`template.yaml`, `samconfig.toml`) | Template validation, packaging, and CloudFormation deployment in `ap-south-1` |

---

## 5. Implementation Summary (Completed vs. Pending)

### Completed & Locally Verified
- **Frontend (`hello_world/frontend/`):**
  - Dashboard overview with 4 KPI cards (Total Feedback, Average Rating, Positive Feedback, Subjects Covered) and Recent Feedback table.
  - Submit Feedback page with client-side validation and toast notifications.
  - Manage Feedback page with live text search, star-rating filter, Edit modal (`GET /feedback/{id}` + `PUT /feedback/{id}`), and Delete confirmation (`DELETE /feedback/{id}`).
  - Analytics page displaying Rating Distribution progress bars and Subject Overview counts.
  - Config-driven switching between Demo Mode and AWS Backend Mode via `config.js`.
- **Backend (`hello_world/app.py`):**
  - Full CRUD handler with `DecimalEncoder` for DynamoDB `Decimal` numbers.
  - Validation for required string fields (`studentId`, `faculty`, `subject`) and integer rating range (`1` to `5`).
  - Paginated DynamoDB `scan()` loop using `LastEvaluatedKey` / `ExclusiveStartKey`.
  - CORS headers on all responses and `OPTIONS` preflight support.
- **Infrastructure & CI/CD Templates (`template.yaml`, `pipeline.yaml`, `buildspec.yml`, `samconfig.toml`):**
  - `template.yaml` defines DynamoDB (`UC06-Feedback`), Lambda (`python3.14`), API Gateway + CORS, CodeDeploy `Canary10Percent5Minutes`, CloudWatch `CanaryErrorAlarm`, `FeedbackDashboard`, and resource `Tags`.
  - `pipeline.yaml` + `buildspec.yml` define the automated 3-stage AWS CodePipeline (`Source` -> `BuildAndTest` -> `DeployCanary`).
- **API Test Collection & Unit Tests (`postman/UC06-FeedbackHub.postman_collection.json`, `tests/unit/test_handler.py`):**
  - 9 automated unit tests covering all CRUD endpoints, pagination, validation, CORS, and DynamoDB error handling pass locally, alongside an importable 7-request Postman test collection.

### Pending (External Blocker)
- **Live AWS Deployment (`sam deploy`) & Live Integration Testing:**
  - Deployment to AWS Account `014132439469` (`ap-south-1`) is currently blocked by an AWS Organizations Service Control Policy (`p-b11y1btk` under Organization `o-4fi3l4b2fv`, Management Account `606880513892`), which denies `cloudformation:GetTemplate` and `s3:ListAllMyBuckets`.
  - Consequently, no live API Gateway endpoint URL exists yet, and `config.js` intentionally keeps `USE_DEMO_DATA: true` and `API_BASE_URL: ""`.

---

## 6. Limitations and Future Scope

### Current Limitations
1. **AWS Deployment Blocked by SCP:** Live cloud execution, CodeDeploy canary shift observation, and CloudWatch live alarm metrics cannot run until SCP `p-b11y1btk` is updated by the Organization administrator.
2. **No Authentication / Role-Based Access:** The API currently uses open CORS (`*`) without Cognito or API key authorization; all users share the administrator portal view.
3. **`scan()` for Listing Records:** `GET /feedback` uses a paginated DynamoDB `scan()`. While suitable for small-to-medium academic datasets, large datasets benefit from Global Secondary Indexes (GSIs) for querying by `studentId`, `subject`, or `createdAt`.
4. **Frontend Hosting:** The frontend is currently served locally via Live Server; in production it can be hosted on Amazon S3 + Amazon CloudFront.

### Future Scope
1. **Amazon Cognito Authentication:** Separate Student and Administrator roles using JWT authorizers on API Gateway.
2. **DynamoDB GSIs:** Add GSIs on `subject` and `createdAt` to replace table scans with efficient `Query` operations.
3. **Static Hosting + CI/CD:** Host `hello_world/frontend/` on S3 + CloudFront and automate `sam validate`, `unittest`, and `sam deploy` via GitHub Actions or AWS CodePipeline.
4. **Automated Canary Smoke Tests:** Add CodeDeploy `PreTraffic` and `PostTraffic` Lambda hooks to verify `/feedback` health automatically during canary shifts.
