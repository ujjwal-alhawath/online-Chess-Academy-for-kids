# AWS Infrastructure as Code (CloudFormation)

## IaC Selection: AWS CloudFormation (Single Standardized System)
- **Why CloudFormation**: Built natively into AWS with zero remote S3/DynamoDB state bootstrap dependencies, inspectable directly as standard YAML in AWS Console/CLI, and well suited for a single student developer maintaining a clean reproducible ECS Fargate + ALB + VPC + Secrets Manager stack.

## Files
1. [bootstrap-ci-oidc.yaml](./bootstrap-ci-oidc.yaml) — One-time GitHub Actions OIDC IAM Deploy Role (no long-lived AWS keys) + Amazon ECR repositories (`chess-hero-backend`, `chess-hero-ml`) with push vulnerability scanning and lifecycle cleanup.
2. [production-stack.yaml](./production-stack.yaml) — VPC (2 public + 2 private subnets + NAT), strict ALB -> Backend -> Private ML Security Groups, ALB (`HTTPS/443`, `WSS`, `idle_timeout=300s`, sticky drain), AWS Secrets Manager secret container, ECS Cluster with Container Insights, single-instance ECS Fargate services (`chess-hero-backend` + private `chess-hero-ml` via ECS Service Connect), CloudWatch Log Groups, Metric Filters, and 7 CloudWatch Alarms + SNS notification topic.
