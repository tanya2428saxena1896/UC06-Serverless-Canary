# UC06 Serverless Canary – Student Feedback Management System (FeedbackHub)

**FeedbackHub** is a serverless student feedback management application built with HTML/CSS/JavaScript, Python, AWS Lambda, Amazon API Gateway, Amazon DynamoDB, AWS SAM, AWS CodeDeploy Canary Deployments (`Canary10Percent5Minutes`), and Amazon CloudWatch.

## Current Project Status

| Area | Status | Notes |
| --- | --- | --- |
| Frontend UI & Demo Mode | Completed & Verified | Runs in Live Server using `localStorage` (`USE_DEMO_DATA: true`) |
| Frontend AWS API Integration | Ready (Standby) | All 5 CRUD endpoints integrated via `hello_world/frontend/config.js`; production mode remains disabled until live API URL is verified |
| Backend Lambda Handler (`hello_world/app.py`) | Completed & Tested | All 5 CRUD endpoints, rating validation (1–5), `Decimal` serialization, DynamoDB scan pagination, CORS headers, and `OPTIONS` preflight |
| AWS SAM Template (`template.yaml`) | Validated & Built | Passed `sam validate --lint` and `sam build --no-cached` with `python3.14` (includes `CanaryErrorAlarm`, `FeedbackDashboard`, and resource `Tags`) |
| CI/CD Pipeline (`pipeline.yaml`, `buildspec.yml`) | Defined & Validated | CodePipeline (`Source` -> `BuildAndTest` -> `DeployCanary`) + CodeBuild spec ready for deployment once SCP is cleared |
| Postman Test Collection | Created & Validated | `postman/UC06-FeedbackHub.postman_collection.json` covering all 5 CRUD endpoints + rating validation test |
| Unit Tests (`tests/unit/test_handler.py`) | Passed (9/9) | Tested locally with `unittest` using an in-memory DynamoDB table double |
### AWS Deployment Status

**Initial AWS Deployment: Successful**

The Serverless Canary Feedback Hub was successfully deployed to AWS Mumbai Region (`ap-south-1`) using AWS SAM and CloudFormation.

Successfully deployed and tested components:

- AWS Lambda backend
- Amazon API Gateway
- Amazon DynamoDB (`UC06-Feedback`)
- AWS CodeDeploy Canary deployment
- Amazon CloudWatch monitoring and alarms

**Testing Results:**
- POST – Create feedback: Successful
- GET – Retrieve feedback: Successful
- GET by ID – Retrieve specific feedback: Successful
- PUT – Update feedback: Successful
- DELETE – Delete feedback: Successful
- CodeDeploy Canary deployment: Successful

**Subsequent Deployment Attempt:**

A later redeployment attempt encountered an AWS Organizations Service Control Policy (SCP) restriction. This did not mean that the earlier successful deployment had failed.

**CI/CD Status:** Pipeline configuration files (`pipeline.yaml` and `buildspec.yml`) are included in the repository. A fully deployed and verified CodePipeline workflow is not currently confirmed.

## Project Structure

```text
UC06-Serverless-Canary/
├── template.yaml                       # AWS SAM template (DynamoDB, Lambda, API Gateway, Canary, Alarm, Dashboard)
├── pipeline.yaml                       # AWS CodePipeline + CodeBuild CI/CD template
├── buildspec.yml                       # CodeBuild spec (unit tests, SAM validate/build/package)
├── samconfig.toml                      # SAM CLI configuration (stack: UC06-Serverless-Canary, region: ap-south-1)
├── README.md                           # Project overview
├── postman/
│   └── UC06-FeedbackHub.postman_collection.json  # Postman API test collection (7 requests)
├── events/
│   └── event.json                      # Sample POST /feedback API Gateway proxy event
├── hello_world/
│   ├── __init__.py
│   ├── app.py                          # Python Lambda CRUD handler
│   ├── requirements.txt                # Runtime dependencies (boto3)
│   └── frontend/                       # FeedbackHub web UI
│       ├── index.html
│       ├── style.css
│       ├── script.js
│       └── config.js
├── tests/
│   ├── requirements.txt
│   ├── unit/
│   │   └── test_handler.py             # Offline unit tests (9 test cases)
│   └── integration/
│       └── test_api_gateway.py         # Post-deployment API Gateway test
└── docs/
    ├── PROJECT_REPORT.md
    ├── SYSTEM_ARCHITECTURE.md
    ├── API_DOCUMENTATION.md
    ├── TESTING_REPORT.md
    ├── AWS_DEPLOYMENT_GUIDE.md
    └── VIVA_QUESTIONS.md
```

> **Note on `hello_world/frontend/`:** The frontend folder currently resides inside `hello_world/frontend/` as originally structured in the project. It works directly with VS Code Live Server and has been preserved without duplication.

## Technology Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (`fetch` API + `localStorage` fallback)
- **Backend:** Python 3.14 (`hello_world/app.py`), `boto3`
- **Cloud / Infrastructure as Code:** AWS SAM (`template.yaml`), Amazon API Gateway (REST API), AWS Lambda (`x86_64`, `python3.14`), Amazon DynamoDB (`UC06-Feedback`, `PAY_PER_REQUEST`), AWS CodeDeploy (`Canary10Percent5Minutes`), Amazon CloudWatch (`UC06-Canary-Lambda-Errors`), AWS X-Ray (`Tracing: Active`)
- **Target Region & Stack:** `ap-south-1` | `UC06-Serverless-Canary`

## Quick Start (Local Development & Verification)

### 1. Run Frontend in Demo Mode
1. Open `hello_world/frontend/index.html` with VS Code **Live Server** (or any static HTTP server).
2. `hello_world/frontend/config.js` defaults to `USE_DEMO_DATA: true` and stores records in browser `localStorage` (`uc06_feedback_data`).

### 2. Validate & Build SAM Application
```powershell
sam validate -t template.yaml --lint
sam build --no-cached -t template.yaml
```
*(If OneDrive locks `.aws-sam\build`, pass `--build-dir <local-temp-path>` outside OneDrive.)*

### 3. Run Backend Unit Tests
```powershell
python -m unittest discover -s tests/unit -v
```

## Documentation Index

- [Project Report](docs/PROJECT_REPORT.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [Testing Report](docs/TESTING_REPORT.md)
- [AWS Deployment Guide & SCP Blocker Analysis](docs/AWS_DEPLOYMENT_GUIDE.md)
- [Viva Questions & Answers](docs/VIVA_QUESTIONS.md)
