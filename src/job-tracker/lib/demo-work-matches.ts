import type { WorkMatch } from "@job-tracker/lib/types";

/**
 * Work matches for the demo board, by demo job id. This is the crawler's real
 * output (job-crawler/src/semantic) for the descriptions in demo-data.ts, not
 * hand-written; rerun the matcher if those descriptions change.
 */
export const DEMO_WORK_MATCHES: Record<string, WorkMatch[]> = {
  "demo-job-1": [
    {
      asks: "Event-driven architecture with Kafka: retries, backpressure and failure handling",
      source: "Techgencia Private Limited",
      evidence: "Designed a Kafka event-driven architecture with retries and backpressure for fault-tolerant processing",
    },
    {
      asks: "Redis caching and query optimisation on busy endpoints",
      source: "ISPG",
      evidence: "Introduced Redis caching and query optimisation, cutting database query times by 15–20%",
    },
    {
      asks: "Docker and automated deployments",
      source: "Techgencia Private Limited",
      evidence: "Containerized services with Docker, cutting deployment time ~60%",
    },
  ],
  "demo-job-2": [
    {
      asks: "Rate limiting and caching for high-traffic APIs",
      source: "Techgencia Private Limited",
      evidence: "Added Redis caching and rate limiting, reducing API latency ~30% and failed requests ~20%",
    },
    {
      asks: "Package and ship services with Docker",
      source: "Techgencia Private Limited",
      evidence: "Containerized services with Docker, cutting deployment time ~60%",
    },
    {
      asks: "TypeScript end to end, PostgreSQL, containers on AWS.",
      source: "Delivery Management System",
      evidence: "An end-to-end delivery platform: a React frontend over Node.js microservices that coordinate through Kafka, with Redis caching and Dockerized services on AWS EC2. Built with Node.js, Microservices, Kafka, Redis, Docker, AWS EC2, React.",
    },
  ],
  "demo-job-3": [
    {
      asks: "MongoDB in production, including replication and read performance",
      source: "Techgencia Private Limited",
      evidence: "Configured MongoDB replica sets, improving read performance ~50% with high availability",
    },
    {
      asks: "Authentication and authorisation with JWT",
      source: "ISPG",
      evidence: "Implemented JWT authentication and payment gateway integration, improving login reliability and transaction stability",
    },
    {
      asks: "Experience with payment gateways and third-party integrations",
      source: "Techgencia Private Limited",
      evidence: "Built Node.js services for Firebase notifications and Stripe payments across multiple apps",
    },
  ],
  "demo-job-4": [
    {
      asks: "Reduced API latency with Redis or similar caching",
      source: "Techgencia Private Limited",
      evidence: "Added Redis caching and rate limiting, reducing API latency ~30% and failed requests ~20%",
    },
    {
      asks: "Asynchronous processing with Kafka or another message queue",
      source: "Delivery Management System",
      evidence: "Events between services, not synchronous calls. Services coordinate through Kafka events rather than calling each other directly, so a slow or failed consumer doesn't block the producer.",
    },
    {
      asks: "Enforced data integrity in PostgreSQL with constraints and transactions",
      source: "Techgencia Private Limited",
      evidence: "Configured MongoDB replica sets, improving read performance ~50% with high availability",
    },
  ],
  "demo-job-5": [
    {
      asks: "Kafka or similar for high-throughput data streams",
      source: "Techgencia Private Limited",
      evidence: "Designed a Kafka event-driven architecture with retries and backpressure for fault-tolerant processing",
    },
    {
      asks: "Hands-on NestJS: modules, guards, validation",
      source: "This website",
      evidence: "A Next.js static export, a separate Vite SPA and a NestJS API in one repo. Static files go to S3 behind CloudFront; the API runs in Docker on EC2. Built with Next.js 16, Vite, NestJS, AWS S3, CloudFront, CloudFront Functions, EC2, Bash.",
    },
    {
      asks: "PostgreSQL and Redis in production",
      source: "Habit Logs",
      evidence: "No custom backend. With RLS doing authorisation in Postgres, the anon key is safe to ship and the app is a static site. Nothing to deploy or patch.",
    },
  ],
  "demo-job-7": [
    {
      asks: "Kafka consumers with retries and backpressure",
      source: "Techgencia Private Limited",
      evidence: "Designed a Kafka event-driven architecture with retries and backpressure for fault-tolerant processing",
    },
    {
      asks: "Streaming pipeline from product events to the warehouse. Kafka consumers in Node.js, schema evolution, exactly-once-ish delivery and backfills.",
      source: "Delivery Management System",
      evidence: "Events between services, not synchronous calls. Services coordinate through Kafka events rather than calling each other directly, so a slow or failed consumer doesn't block the producer.",
    },
    {
      asks: "Scheduled pipelines with monitoring and partial-failure handling",
      source: "ISPG",
      evidence: "Automated recurring operations with cron jobs and notification services",
    },
  ],
  "demo-job-14": [
    {
      asks: "MongoDB replica sets and high availability",
      source: "Techgencia Private Limited",
      evidence: "Configured MongoDB replica sets, improving read performance ~50% with high availability",
    },
    {
      asks: "Containerised deployments with Docker and CI",
      source: "Techgencia Private Limited",
      evidence: "Containerized services with Docker, cutting deployment time ~60%",
    },
    {
      asks: "Judgement about when a modular monolith is the better choice",
      source: "Squat: workout tracker API",
      evidence: "Modular monolith over microservices. One deployable with clear modules (auth, programs, workouts, workout-sessions, exercises, health). Sessions and programs share transactions, which would be a distributed-transaction problem across services.",
    },
  ],
};
