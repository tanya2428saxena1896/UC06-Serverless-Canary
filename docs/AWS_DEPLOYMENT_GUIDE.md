# AWS Deployment Guide & SCP Blocker Analysis

## 1. Deployment Configuration Summary

| Setting | Value |
| --- | --- |
| Stack Name | `UC06-Serverless-Canary` |
| AWS Region | `ap-south-1` (Mumbai) |
| Lambda Runtime | `python3.14` (`x86_64`) |
| DynamoDB Table | `UC06-Feedback` (`PAY_PER_REQUEST`) |
| Canary Strategy | `Canary10Percent5Minutes` on alias `PROD` |
| CloudWatch Alarm | `UC06-Canary-Lambda-Errors` (`Errors >= 1` in 60s) |
| IAM Capability | `CAPABILITY_IAM` |

---

## 2. Current AWS Deployment Blocker (AWS Organizations SCP)

Live deployment from `sam deploy` is currently blocked by an **AWS Organizations Service Control Policy (SCP)**.

### Observed Environment Details
- **Member AWS Account ID:** `014132439469`
- **IAM User:** `uc06-deployer`
- **AWS Organization ID:** `o-4fi3l4b2fv`
- **Management Account ID:** `606880513892`
- **Blocking SCP ID:** `p-b11y1btk`
- **Explicitly Denied Actions Observed:**
  - `cloudformation:GetTemplate`
  - `s3:ListAllMyBuckets`

### Why This Blocks Deployment
1. In AWS Organizations, an **SCP defines the maximum available permissions** for every IAM user and role in member account `014132439469`. Even if `uc06-deployer` has full IAM permissions (`AdministratorAccess`), an explicit `Deny` (or missing `Allow` in an allowlist SCP) in `p-b11y1btk` overrides IAM policies.
2. `sam deploy` (configured with `resolve_s3 = true` in `samconfig.toml`) must access/create a SAM deployment S3 bucket (`s3:ListAllMyBuckets`, `s3:CreateBucket`, `s3:PutObject`) and manage CloudFormation stacks/change sets (`cloudformation:GetTemplate`, `CreateChangeSet`, `ExecuteChangeSet`, `DescribeStacks`), plus create IAM roles, Lambda functions, API Gateway APIs, DynamoDB tables, CodeDeploy deployment groups, and CloudWatch alarms.
3. Because `p-b11y1btk` is managed at the **Organization / Management Account (`606880513892`)** level, the member account (`014132439469`) **cannot** modify, detach, or bypass `p-b11y1btk`.

---

## 3. Resolution Path & Escalation Template

### Step A: Contact Organization Administrator (`606880513892`)
Ask the administrator of Management Account `606880513892` (Organization `o-4fi3l4b2fv`) to inspect SCP `p-b11y1btk` and either:
- Move account `014132439469` to an OU permitting sandbox/project deployments, **or**
- Update `p-b11y1btk` so `ap-south-1` permits:
  - `cloudformation:*`
  - `s3:*` (for SAM deployment artifacts)
  - `lambda:*`
  - `apigateway:*`
  - `dynamodb:*`
  - `codedeploy:*`
  - `cloudwatch:*`
  - `logs:*`
  - `xray:*`
  - `iam:CreateRole`, `iam:AttachRolePolicy`, `iam:PutRolePolicy`, `iam:PassRole`, `iam:GetRole`, `iam:DeleteRole`

### Step B: AWS Support Escalation (If Management Account Admin Is Unknown / Unreachable)
Open an **Account & Billing** support case in the AWS Console (available even on the Basic Support plan at no extra fee):

> **Subject:** SCP AccessDenied Blocking CloudFormation & S3 in Member Account `014132439469`
>
> **Details:**
> - **AWS Account ID:** `014132439469`
> - **IAM Principal:** `uc06-deployer`
> - **AWS Organization ID:** `o-4fi3l4b2fv`
> - **Management Account ID:** `606880513892`
> - **Blocking SCP ID:** `p-b11y1btk`
> - **Region:** `ap-south-1`
> - **Observed Errors:** Explicit SCP `AccessDenied` on `cloudformation:GetTemplate` and `s3:ListAllMyBuckets` during `sam deploy`.
> - **Request:** Please clarify the governance status of Organization `o-4fi3l4b2fv` / SCP `p-b11y1btk` or advise on the sanctioned steps to enable CloudFormation/SAM deployment for this academic project (or detach from the restricted OU via management account authorization).

---

## 4. Cost Estimate & Considerations (Before Deploying)

Before deploying `template.yaml` or `pipeline.yaml` once the SCP blocker is cleared, review potential AWS charges in `ap-south-1` (illustrative academic demo workload: ~1,000 API requests/month, < 10 MB data):

| AWS Service | Free Tier Allowance | Estimated Academic Demo Cost |
| --- | --- | --- |
| **AWS Lambda** | 1M requests + 400,000 GB-s/month (Always Free) | \$0.00 |
| **Amazon DynamoDB (`PAY_PER_REQUEST`)** | 25 GB storage + 25 WCU/RCU equivalent free tier | \$0.00 – \$0.05/month |
| **Amazon API Gateway (REST)** | 1M calls/month (12-month Free Tier); ~\$3.50/M thereafter | \$0.00 (Free Tier) / < \$0.01 |
| **Amazon CloudWatch** | 10 alarms, 3 dashboards (up to 50 metrics), 5 GB logs free | \$0.00 |
| **AWS CodePipeline** | 1 free active pipeline/month (V1) | \$0.00 (within 1 active pipeline) |
| **AWS CodeBuild (`BUILD_GENERAL1_SMALL`)** | 100 build minutes/month (Always Free) | \$0.00 |
| **Amazon S3 + AWS X-Ray** | 5 GB S3 (12 mo) / 100,000 X-Ray traces/month | \$0.00 – \$0.05/month |

- **Resource Tags:** Resources in `template.yaml` and `pipeline.yaml` are tagged with `Project: UC06-Serverless-Canary` and `UseCase: UC06` for cost tracking.
- **Cleanup:** Run `sam delete --stack-name UC06-Serverless-Canary --region ap-south-1` (and delete the pipeline stack if deployed) immediately after evaluation to prevent ongoing storage/log charges.

---

## 5. Deployment & Frontend Activation Procedure (Once SCP Is Cleared)

1. **Verify AWS Identity (non-mutating):**
   ```powershell
   aws sts get-caller-identity
   ```
2. **Validate and Build:**
   ```powershell
   sam validate -t template.yaml --lint
   sam build --no-cached -t template.yaml
   ```
   *(If OneDrive locks `.aws-sam\build`, pause OneDrive sync temporarily or pass `--build-dir C:\temp\uc06-build` and deploy using `--template-file C:\temp\uc06-build\template.yaml`.)*
3. **Deploy to `ap-south-1`:**
   ```powershell
   sam deploy --region ap-south-1
   ```
   Confirm the CloudFormation changeset when prompted (`confirm_changeset = true` in `samconfig.toml`).
4. **Verify CloudFormation Outputs:**
   Note `FeedbackApiBaseUrl` (e.g., `https://<api-id>.execute-api.ap-south-1.amazonaws.com/Prod`).
5. **Run Cloud Integration Test:**
   ```powershell
   $env:AWS_SAM_STACK_NAME="UC06-Serverless-Canary"
   python -m pytest tests/integration -v
   ```
6. **Activate Production Frontend Config (`hello_world/frontend/config.js`):**
   Only **after** verifying the live API URL works, update `hello_world/frontend/config.js`:
   ```javascript
   window.APP_CONFIG = {
       API_BASE_URL: "<verified-FeedbackApiBaseUrl>",
       USE_DEMO_DATA: false,
       APP_NAME: "UC06 Serverless Canary",
       APP_VERSION: "1.0.0",
       ENVIRONMENT: "production"
   };
   ```
