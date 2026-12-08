export const navLinks = [
  { id: "about", label: "About" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "skills", label: "Skills" },
  { id: "education", label: "Education" },
  { id: "contact", label: "Contact" },
] as const;

export const site = {
  name: "Abhishek N",
  role: "Backend Engineer",
  headline:
    "I build backend systems that stay calm under load: APIs, event-driven services and the data layer underneath them.",
  location: "Kerala, India",
  availability: "Open to backend roles · On-site or remote",
  url: "https://abhishekn.dev",
  resumeHref: "/Abhishek_N_SDE.pdf",
};

/** Hero proof strip. Each figure is from the resume. */
export const proofPoints = [
  { value: "3+ yrs", label: "shipping backend in production" },
  { value: "~30%", label: "lower API latency with Redis caching" },
  { value: "~50%", label: "faster reads via MongoDB replica sets" },
  { value: "~60%", label: "faster deploys after containerizing" },
];

export type SkillGroup = {
  title: string;
  items: string[];
};

export const skillGroups: SkillGroup[] = [
  {
    title: "Languages",
    items: ["JavaScript", "TypeScript", "Python", "Java"],
  },
  {
    title: "Backend",
    items: ["Node.js", "NestJS", "Express.js", "REST", "JWT / OAuth", "Spring Boot"],
  },
  {
    title: "Data & messaging",
    items: ["PostgreSQL", "MongoDB", "Redis", "Kafka", "Prisma", "Supabase"],
  },
  {
    title: "Infrastructure",
    items: ["Docker", "AWS (EC2, S3, CloudFront)", "GitHub Actions", "Jenkins", "Linux", "Bash"],
  },
  {
    title: "Quality & tooling",
    items: ["Jest", "Swagger / OpenAPI", "Postman", "Git"],
  },
  {
    title: "Frontend",
    items: ["Angular", "React", "Next.js", "Bootstrap"],
  },
];

export type ExperienceEntry = {
  company: string;
  role?: string;
  location?: string;
  period: string;
  highlights: string[];
  stack?: string[];
};

export const experience: ExperienceEntry[] = [
  {
    company: "ISPG",
    role: "Full Stack Developer",
    location: "Kerala, India",
    period: "May 2025 – Feb 2026",
    highlights: [
      "Introduced Redis caching and query optimisation, cutting database query times by 15–20%",
      "Built and maintained the CRM backend with Odoo ERP integration, reducing manual updates by ~25%",
      "Implemented JWT authentication and payment gateway integration, improving login reliability and transaction stability",
      "Automated recurring operations with cron jobs and notification services",
    ],
    stack: ["Node.js", "Redis", "JWT", "Odoo ERP", "Payments", "Cron"],
  },
  {
    company: "Techgencia Private Limited",
    role: "Full-Stack Developer",
    location: "Kerala, India",
    period: "Sep 2023 – Feb 2025",
    highlights: [
      "Added Redis caching and rate limiting, reducing API latency ~30% and failed requests ~20%",
      "Designed a Kafka event-driven architecture with retries and backpressure for fault-tolerant processing",
      "Configured MongoDB replica sets, improving read performance ~50% with high availability",
      "Containerized services with Docker, cutting deployment time ~60%",
      "Built Node.js services for Firebase notifications and Stripe payments across multiple apps",
      "Improved LCP ~20% on an Angular soccer league application",
    ],
    stack: ["Node.js", "Kafka", "Redis", "MongoDB", "Docker", "Stripe", "Firebase", "Angular"],
  },
  {
    company: "NeST Digital",
    role: "Software Engineer Trainee",
    location: "Kerala, India",
    period: "Aug 2022 – Aug 2023",
    highlights: [
      "Built NestJS backend services (10+ endpoints) for a charging-station management system, with Stripe payments and Kafka for high-throughput data streams",
      "Led the proof of concept and migration of a legacy desktop app to Angular with a Node.js backend; Jenkins automation cut deployment time ~40%",
      "Delivered 15+ responsive Angular pages integrated with REST APIs",
    ],
    stack: ["NestJS", "Kafka", "Stripe", "Docker", "Jenkins", "Angular"],
  },
];

export type EducationEntry = {
  id: string;
  degree: string;
  institution: string;
};

export const education: EducationEntry[] = [
  {
    id: "mca",
    degree: "Masters of Computer Application (MCA)",
    institution: "SCMS School of Engineering and Technology (SSET)",
  },
  {
    id: "bca",
    degree: "Bachelor of Computer Application (BCA)",
    institution:
      "St. Joseph's College Devagiri (Autonomous), Devagiri Calicut",
  },
  {
    id: "dca",
    degree: "Diploma in Computer Applications (DCA)",
    institution: "G-TEC PERAMBRA",
  },
];

export const about = {
  body: "I'm Abhishek N, a backend engineer in Kerala focused on Node.js, NestJS and distributed systems. Over three years and three product companies I've shipped Kafka event flows, Redis caching, payment integrations and production deploys. Outside work I run my own small production systems end to end (schema, API, auth, scheduled jobs, infrastructure), and each one is written up below with a live demo. Open to backend and platform roles.",
  stats: [
    { value: "3+", label: "Years in production" },
    { value: "3", label: "Product companies" },
    { value: "4", label: "Systems I run end to end" },
  ],
};

export const contact = {
  email: "codebyabhishekn@gmail.com",
  phone: "+91 75598 96375",
  blurb:
    "Open to backend and platform roles. If you are building systems that need careful architecture, let's talk.",
};

export const social = {
  github: "https://github.com/itsmeabhishekn",
  linkedin: "https://linkedin.com/in/abhishekncode/",
};
