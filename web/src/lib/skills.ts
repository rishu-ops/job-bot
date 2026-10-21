/**
 * Known skills, written the way profiles store them: "main name|other spelling|…".
 * Used to pull skills out of a resume or description, and as suggestions.
 */
export const SKILLS: string[] = [
  // frontend
  "react|react.js|reactjs", "next.js|nextjs|next js", "javascript|js|es6", "typescript|ts", "html|html5",
  "css|css3|scss|sass", "tailwind|tailwindcss|tailwind css", "redux|redux toolkit|zustand", "vue|vue.js|vuejs",
  "angular|angularjs", "svelte", "material ui|mui|shadcn|chakra ui|bootstrap", "react native", "jquery",
  "webpack|vite", "graphql|apollo", "three.js|threejs", "framer motion",
  // backend
  "node.js|nodejs|node", "express|express.js|expressjs", "nestjs|nest.js", "python", "django", "flask",
  "fastapi", "java", "spring boot|spring", "go|golang", "rust", "php", "laravel", "ruby on rails|rails",
  "c#|.net|asp.net", "rest api|restful|rest apis", "microservices", "websocket|socket.io", "kafka", "rabbitmq",
  // data
  "mysql", "postgresql|postgres", "mongodb|mongo", "redis", "sqlite", "sql", "firebase", "supabase",
  "sequelize|prisma|typeorm|mongoose", "elasticsearch", "dynamodb",
  // cloud / devops
  "aws", "gcp|google cloud", "azure", "docker", "kubernetes|k8s", "ci/cd|github actions|jenkins", "linux",
  "nginx", "terraform", "vercel|netlify",
  // ai / data science
  "machine learning|ml", "deep learning", "nlp", "llm|large language models", "generative ai|genai|gen ai",
  "langchain|llamaindex", "openai|gpt", "rag", "pytorch", "tensorflow|keras", "scikit-learn|sklearn",
  "pandas", "numpy", "computer vision|opencv", "hugging face|huggingface", "prompt engineering",
  "data analysis|data analytics", "power bi|tableau",
  // testing / tools
  "jest|vitest", "cypress|playwright", "git|github", "figma", "jira", "agile|scrum",
];

/** Suggested job types, with the title words that identify them. */
export const ROLE_PRESETS = [
  { search: "Frontend Developer", titleWords: ["frontend", "react", "next.js", "nextjs", "ui developer", "ui engineer", "javascript developer"] },
  { search: "Full Stack Developer", titleWords: ["fullstack", "mern", "mean"] },
  { search: "MERN Stack Developer", titleWords: ["mern", "fullstack"] },
  { search: "Backend Developer Node.js", titleWords: ["backend", "node", "nodejs", "node.js", "express"] },
  { search: "Python Developer", titleWords: ["python", "django", "flask", "fastapi"] },
  { search: "AI Engineer", titleWords: ["ai", "ml", "genai", "llm", "machine learning", "artificial intelligence"] },
  { search: "Data Analyst", titleWords: ["data analyst", "analytics", "bi developer"] },
  { search: "React Native Developer", titleWords: ["react native", "mobile", "android", "ios"] },
  { search: "DevOps Engineer", titleWords: ["devops", "sre", "cloud", "platform"] },
  { search: "Java Developer", titleWords: ["java", "spring"] },
];

export const CITY_SUGGESTIONS = [
  "Bangalore", "Delhi NCR", "Gurugram", "Noida", "Hyderabad", "Pune", "Mumbai", "Chennai",
  "Kolkata", "Ahmedabad", "Chandigarh", "Mohali", "Jaipur", "Indore", "Kochi", "Remote",
];

export const DEFAULT_SKIP_WORDS = [
  "senior", "sr", "lead", "principal", "staff", "architect", "manager", "head", "director",
  "intern", "internship", "contract", "contractual", "freelance", "part time", "parttime", "temporary",
];

function has(word: string, text: string) {
  const w = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9.])${w}(?![a-z0-9])`, "i").test(text);
}

/** Skills from SKILLS that appear in the text (in the stored "a|b" form). */
export function findSkills(text: string): string[] {
  return SKILLS.filter((s) => s.split("|").some((alias) => has(alias, text)));
}
