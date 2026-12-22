import { clampPercentage } from '../shared/blockGrid';
import { SKILLS_DATA } from '../skills/skills.data';
import type { SkillItem, SkillsConfig } from '../skills/types';
import type { RawProfileSkill, UserProfileData } from './types';

const DEVICON_CDN_BASE = 'https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons';

interface TechCatalogEntry {
  id: string;
  name: string;
  aliases: readonly string[];
  color: string;
  lightColor?: string;
  deviconPath?: string;
  invertOnDark?: boolean;
}

const FALLBACK_PALETTE = [
  '#38BDF8',
  '#A855F7',
  '#10B981',
  '#F59E0B',
  '#F43F5E',
  '#6366F1',
  '#14B8A6',
  '#EC4899',
];

const LOCAL_BUNDLED_BY_ID = new Map<string, SkillItem>(
  SKILLS_DATA.skills.map((skill) => [skill.id, skill])
);

const TECH_CATALOG: readonly TechCatalogEntry[] = [
  // Core ya empaquetadas localmente (reutilizan sus assets locales)
  { id: 'java', name: 'Java', aliases: ['java 8', 'java 8+', 'java 17', 'java 21', 'jdk', 'openjdk'], color: '#F89820', lightColor: '#EA7C00' },
  { id: 'spring-boot', name: 'Spring Boot', aliases: ['spring', 'springboot', 'spring framework', 'spring security'], color: '#6DB33F', lightColor: '#589C2B' },
  { id: 'git', name: 'Git', aliases: [], color: '#F05032', lightColor: '#DF3F20' },
  { id: 'postgresql', name: 'PostgreSQL', aliases: ['postgres', 'psql', 'pg'], color: '#4F80FF', lightColor: '#336791' },
  { id: 'mysql', name: 'MySQL', aliases: ['mariadb'], color: '#00B4D8', lightColor: '#00758F' },
  { id: 'sql-server', name: 'SQL Server', aliases: ['mssql', 'sqlserver', 'microsoft sql server', 'ms sql', 'tsql', 't-sql'], color: '#FF3B5C', lightColor: '#CC2927' },
  { id: 'javascript', name: 'JavaScript', aliases: ['js', 'es6', 'ecmascript'], color: '#F7DF1E', lightColor: '#D4A000' },
  { id: 'docker', name: 'Docker', aliases: ['docker compose', 'docker-compose'], color: '#2496ED', lightColor: '#0D78D1' },
  { id: 'typescript', name: 'TypeScript', aliases: ['ts'], color: '#3B82F6', lightColor: '#2563EB' },
  { id: 'angular', name: 'Angular', aliases: ['angularjs'], color: '#FF2D55', lightColor: '#DD0031' },
  { id: 'aws', name: 'AWS', aliases: ['amazon web services', 'aws serverless', 'lambda'], color: '#FF9900', lightColor: '#E07B00' },

  // Lenguajes
  { id: 'python', name: 'Python', aliases: ['py', 'python3'], color: '#3776AB', lightColor: '#2B5B84', deviconPath: 'python/python-original.svg' },
  { id: 'go', name: 'Go', aliases: ['golang'], color: '#00ADD8', lightColor: '#008BB2', deviconPath: 'go/go-original-wordmark.svg' },
  { id: 'rust', name: 'Rust', aliases: ['rs'], color: '#F97316', lightColor: '#C2410C', deviconPath: 'rust/rust-original.svg', invertOnDark: true },
  { id: 'csharp', name: 'C#', aliases: ['c#', 'c-sharp', 'dotnet-csharp'], color: '#A855F7', lightColor: '#7E22CE', deviconPath: 'csharp/csharp-original.svg' },
  { id: 'cplusplus', name: 'C++', aliases: ['c++', 'cpp'], color: '#3B82F6', lightColor: '#00599C', deviconPath: 'cplusplus/cplusplus-original.svg' },
  { id: 'c', name: 'C', aliases: ['c lang'], color: '#60A5FA', lightColor: '#2563EB', deviconPath: 'c/c-original.svg' },
  { id: 'php', name: 'PHP', aliases: [], color: '#8B93D4', lightColor: '#5B62A3', deviconPath: 'php/php-original.svg' },
  { id: 'ruby', name: 'Ruby', aliases: ['rb'], color: '#EF4444', lightColor: '#CC342D', deviconPath: 'ruby/ruby-original.svg' },
  { id: 'kotlin', name: 'Kotlin', aliases: ['kt'], color: '#A855F7', lightColor: '#7F52FF', deviconPath: 'kotlin/kotlin-original.svg' },
  { id: 'swift', name: 'Swift', aliases: [], color: '#F05138', lightColor: '#D93E26', deviconPath: 'swift/swift-original.svg' },
  { id: 'dart', name: 'Dart', aliases: [], color: '#00B4AB', lightColor: '#0175C2', deviconPath: 'dart/dart-original.svg' },
  { id: 'sql', name: 'SQL', aliases: ['plsql', 'pl/sql'], color: '#38BDF8', lightColor: '#0284C7', deviconPath: 'azuresqldatabase/azuresqldatabase-original.svg' },
  { id: 'html5', name: 'HTML5', aliases: ['html'], color: '#E34F26', lightColor: '#D84315', deviconPath: 'html5/html5-original.svg' },
  { id: 'css3', name: 'CSS3', aliases: ['css'], color: '#2965F1', lightColor: '#1572B6', deviconPath: 'css3/css3-original.svg' },
  { id: 'bash', name: 'Bash', aliases: ['shell', 'sh', 'zsh'], color: '#4EAA25', lightColor: '#2E7D32', deviconPath: 'bash/bash-original.svg', invertOnDark: true },

  // Frontend & Mobile
  { id: 'react', name: 'React', aliases: ['reactjs', 'react.js', 'react native'], color: '#61DAFB', lightColor: '#0284C7', deviconPath: 'react/react-original.svg' },
  { id: 'nextjs', name: 'Next.js', aliases: ['next', 'next.js'], color: '#E5E7EB', lightColor: '#111111', deviconPath: 'nextjs/nextjs-original.svg', invertOnDark: true },
  { id: 'vue', name: 'Vue.js', aliases: ['vue', 'vuejs', 'vue 3'], color: '#42B883', lightColor: '#2E8B57', deviconPath: 'vuejs/vuejs-original.svg' },
  { id: 'nuxt', name: 'Nuxt', aliases: ['nuxtjs', 'nuxt.js'], color: '#00DC82', lightColor: '#00A862', deviconPath: 'nuxtjs/nuxtjs-original.svg' },
  { id: 'svelte', name: 'Svelte', aliases: ['sveltekit'], color: '#FF3E00', lightColor: '#E03500', deviconPath: 'svelte/svelte-original.svg' },
  { id: 'astro', name: 'Astro', aliases: ['astrojs'], color: '#FF5D01', lightColor: '#D94B00', deviconPath: 'astro/astro-original.svg', invertOnDark: true },
  { id: 'tailwindcss', name: 'Tailwind CSS', aliases: ['tailwind', 'tw'], color: '#38BDF8', lightColor: '#0284C7', deviconPath: 'tailwindcss/tailwindcss-original.svg' },
  { id: 'sass', name: 'Sass', aliases: ['scss'], color: '#EC4899', lightColor: '#CC6699', deviconPath: 'sass/sass-original.svg' },
  { id: 'bootstrap', name: 'Bootstrap', aliases: [], color: '#8B5CF6', lightColor: '#7952B3', deviconPath: 'bootstrap/bootstrap-original.svg' },
  { id: 'vite', name: 'Vite', aliases: ['vitejs'], color: '#A855F7', lightColor: '#7C3AED', deviconPath: 'vitejs/vitejs-original.svg' },
  { id: 'webpack', name: 'Webpack', aliases: [], color: '#60A5FA', lightColor: '#1C78C0', deviconPath: 'webpack/webpack-original.svg' },
  { id: 'flutter', name: 'Flutter', aliases: [], color: '#38BDF8', lightColor: '#02569B', deviconPath: 'flutter/flutter-original.svg' },
  { id: 'android', name: 'Android', aliases: [], color: '#3DDC84', lightColor: '#1B873F', deviconPath: 'android/android-original.svg' },
  { id: 'electron', name: 'Electron', aliases: [], color: '#67E8F9', lightColor: '#0E7490', deviconPath: 'electron/electron-original.svg' },

  // Backend & Frameworks
  { id: 'nodejs', name: 'Node.js', aliases: ['node', 'node.js'], color: '#5FA04E', lightColor: '#3C873A', deviconPath: 'nodejs/nodejs-original.svg' },
  { id: 'express', name: 'Express', aliases: ['expressjs', 'express.js'], color: '#E5E7EB', lightColor: '#111111', deviconPath: 'express/express-original.svg', invertOnDark: true },
  { id: 'nestjs', name: 'NestJS', aliases: ['nest', 'nest.js'], color: '#E0234E', lightColor: '#C81D44', deviconPath: 'nestjs/nestjs-original.svg' },
  { id: 'dotnet', name: '.NET', aliases: ['.net', 'asp.net', 'aspnet', 'dotnet core', '.net core'], color: '#8B5CF6', lightColor: '#512BD4', deviconPath: 'dotnetcore/dotnetcore-original.svg' },
  { id: 'django', name: 'Django', aliases: [], color: '#22C55E', lightColor: '#0C4B33', deviconPath: 'django/django-plain.svg' },
  { id: 'fastapi', name: 'FastAPI', aliases: [], color: '#14B8A6', lightColor: '#009688', deviconPath: 'fastapi/fastapi-original.svg' },
  { id: 'flask', name: 'Flask', aliases: [], color: '#E5E7EB', lightColor: '#111111', deviconPath: 'flask/flask-original.svg', invertOnDark: true },
  { id: 'laravel', name: 'Laravel', aliases: [], color: '#FF2D20', lightColor: '#E12217', deviconPath: 'laravel/laravel-original.svg' },
  { id: 'rails', name: 'Ruby on Rails', aliases: ['ror'], color: '#EF4444', lightColor: '#CC0000', deviconPath: 'rails/rails-plain.svg' },
  { id: 'graphql', name: 'GraphQL', aliases: ['gql'], color: '#E535AB', lightColor: '#C71F8F', deviconPath: 'graphql/graphql-plain.svg' },
  { id: 'prisma', name: 'Prisma', aliases: [], color: '#60A5FA', lightColor: '#2D3748', deviconPath: 'prisma/prisma-original.svg', invertOnDark: true },

  // Bases de datos & Mensajería
  { id: 'mongodb', name: 'MongoDB', aliases: ['mongo'], color: '#47A248', lightColor: '#2E7D32', deviconPath: 'mongodb/mongodb-original.svg' },
  { id: 'redis', name: 'Redis', aliases: [], color: '#FF4438', lightColor: '#D82C20', deviconPath: 'redis/redis-original.svg' },
  { id: 'sqlite', name: 'SQLite', aliases: [], color: '#38BDF8', lightColor: '#003B57', deviconPath: 'sqlite/sqlite-original.svg' },
  { id: 'oracle', name: 'Oracle DB', aliases: ['oracle', 'oracle database'], color: '#F80000', lightColor: '#C70000', deviconPath: 'oracle/oracle-original.svg' },
  { id: 'firebase', name: 'Firebase', aliases: [], color: '#FFCA28', lightColor: '#D99B00', deviconPath: 'firebase/firebase-original.svg' },
  { id: 'supabase', name: 'Supabase', aliases: [], color: '#3ECF8E', lightColor: '#1D9B64', deviconPath: 'supabase/supabase-original.svg' },
  { id: 'kafka', name: 'Apache Kafka', aliases: ['kafka'], color: '#E5E7EB', lightColor: '#231F20', deviconPath: 'apachekafka/apachekafka-original.svg', invertOnDark: true },
  { id: 'rabbitmq', name: 'RabbitMQ', aliases: [], color: '#FF6600', lightColor: '#D95300', deviconPath: 'rabbitmq/rabbitmq-original.svg' },

  // Cloud, DevOps & Testing
  { id: 'kubernetes', name: 'Kubernetes', aliases: ['k8s'], color: '#326CE5', lightColor: '#2554B8', deviconPath: 'kubernetes/kubernetes-original.svg' },
  { id: 'terraform', name: 'Terraform', aliases: ['tf'], color: '#844FBA', lightColor: '#6B38A3', deviconPath: 'terraform/terraform-original.svg' },
  { id: 'gcp', name: 'Google Cloud', aliases: ['google cloud', 'google cloud platform'], color: '#4285F4', lightColor: '#1A73E8', deviconPath: 'googlecloud/googlecloud-original.svg' },
  { id: 'azure', name: 'Azure', aliases: ['microsoft azure'], color: '#0089D6', lightColor: '#0067B8', deviconPath: 'azure/azure-original.svg' },
  { id: 'cloudflare', name: 'Cloudflare', aliases: ['wrangler'], color: '#F38020', lightColor: '#D96B0F', deviconPath: 'cloudflare/cloudflare-original.svg' },
  { id: 'linux', name: 'Linux', aliases: ['ubuntu', 'debian'], color: '#FCC624', lightColor: '#C48F00', deviconPath: 'linux/linux-original.svg' },
  { id: 'nginx', name: 'Nginx', aliases: [], color: '#009639', lightColor: '#007A2E', deviconPath: 'nginx/nginx-original.svg' },
  { id: 'github', name: 'GitHub', aliases: ['github actions'], color: '#E5E7EB', lightColor: '#181717', deviconPath: 'github/github-original.svg', invertOnDark: true },
  { id: 'gitlab', name: 'GitLab', aliases: ['gitlab ci'], color: '#FC6D26', lightColor: '#E24329', deviconPath: 'gitlab/gitlab-original.svg' },
  { id: 'jenkins', name: 'Jenkins', aliases: [], color: '#EF4444', lightColor: '#D33833', deviconPath: 'jenkins/jenkins-original.svg' },
  { id: 'maven', name: 'Maven', aliases: ['apache maven'], color: '#E11D48', lightColor: '#C71A36', deviconPath: 'maven/maven-original.svg' },
  { id: 'gradle', name: 'Gradle', aliases: [], color: '#02303A', lightColor: '#02303A', deviconPath: 'gradle/gradle-original.svg', invertOnDark: true },
  { id: 'jest', name: 'Jest', aliases: [], color: '#C21325', lightColor: '#99101E', deviconPath: 'jest/jest-plain.svg' },
  { id: 'vitest', name: 'Vitest', aliases: [], color: '#729B1B', lightColor: '#5B7C15', deviconPath: 'vitest/vitest-original.svg' },
  { id: 'playwright', name: 'Playwright', aliases: [], color: '#2EAD33', lightColor: '#1E8722', deviconPath: 'playwright/playwright-original.svg' },
  { id: 'cypress', name: 'Cypress', aliases: [], color: '#69D3A7', lightColor: '#17202C', deviconPath: 'cypressio/cypressio-original.svg', invertOnDark: true },

  // Data / AI & Diseño
  { id: 'pytorch', name: 'PyTorch', aliases: [], color: '#EE4C2C', lightColor: '#CE3B1E', deviconPath: 'pytorch/pytorch-original.svg' },
  { id: 'tensorflow', name: 'TensorFlow', aliases: [], color: '#FF6F00', lightColor: '#E05D00', deviconPath: 'tensorflow/tensorflow-original.svg' },
  { id: 'pandas', name: 'Pandas', aliases: [], color: '#6366F1', lightColor: '#150458', deviconPath: 'pandas/pandas-original.svg', invertOnDark: true },
  { id: 'figma', name: 'Figma', aliases: [], color: '#A259FF', lightColor: '#7C3AED', deviconPath: 'figma/figma-original.svg' },
];

function normalizeLookup(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const LOOKUP_MAP = new Map<string, TechCatalogEntry>();
for (const entry of TECH_CATALOG) {
  LOOKUP_MAP.set(normalizeLookup(entry.id), entry);
  LOOKUP_MAP.set(normalizeLookup(entry.name), entry);
  for (const alias of entry.aliases) {
    LOOKUP_MAP.set(normalizeLookup(alias), entry);
  }
}

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

export function buildMonogramDataUri(name: string, color: string): string {
  const words = name.trim().split(/[\s./+-]+/).filter(Boolean);
  const rawLetters =
    words.length >= 2
      ? words[0][0] + words[1][0]
      : name.trim().slice(0, 2);
  const initials = rawLetters.toUpperCase().replace(/[^A-Z0-9+#]/g, '') || '?';
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#ffffff';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="3" fill="none" stroke="${safeColor}" stroke-width="1.6"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${safeColor}" font-family="ui-monospace, monospace" font-size="10" font-weight="700">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface ResolveProfileOptions {
  iconBaseUrl?: string;
}

export function resolveSkillItem(
  raw: RawProfileSkill,
  options: ResolveProfileOptions = {}
): SkillItem {
  const level = clampPercentage(raw.level);
  const lookup = LOOKUP_MAP.get(normalizeLookup(raw.name));

  if (lookup) {
    const bundled = LOCAL_BUNDLED_BY_ID.get(lookup.id);
    if (bundled) {
      return {
        ...bundled,
        level,
        ...(raw.detail ? { detail: raw.detail } : {}),
      };
    }

    const iconBase = (options.iconBaseUrl ?? DEVICON_CDN_BASE).replace(/\/+$/, '');
    const fallbackIconUrl = buildMonogramDataUri(lookup.name, lookup.color);
    const iconUrl = lookup.deviconPath
      ? `${iconBase}/${lookup.deviconPath}`
      : fallbackIconUrl;

    return {
      id: lookup.id,
      name: lookup.name,
      level,
      color: lookup.color,
      lightColor: lookup.lightColor ?? lookup.color,
      iconUrl,
      invertOnDark: lookup.invertOnDark,
      fallbackIconUrl,
      ...(raw.detail ? { detail: raw.detail } : {}),
    };
  }

  const color = hashColor(raw.name);
  const id = normalizeLookup(raw.name).replace(/[^a-z0-9]+/g, '-') || 'tech';
  const mono = buildMonogramDataUri(raw.name, color);

  return {
    id,
    name: raw.name.trim(),
    level,
    color,
    lightColor: color,
    iconUrl: mono,
    fallbackIconUrl: mono,
    ...(raw.detail ? { detail: raw.detail } : {}),
  };
}

export function resolveProfileToSkillsConfig(
  profile: UserProfileData,
  options: ResolveProfileOptions = {}
): SkillsConfig {
  const handle = profile.user ? `@${profile.user}` : 'Mi perfil';
  return {
    handle,
    titlePrefix: 'Tech',
    titleAccent: 'Stack.',
    subtitle: profile.subtitle,
    ...(profile.overallTier ? { manualOverall: { tier: profile.overallTier } } : {}),
    skills: profile.skills.map((skill) => resolveSkillItem(skill, options)),
  };
}

export function extractUserProfileFromConfig(config: SkillsConfig): UserProfileData {
  return {
    user: config.handle.replace(/^@+/, ''),
    subtitle: config.subtitle,
    ...(config.manualOverall?.tier ? { overallTier: config.manualOverall.tier } : {}),
    skills: config.skills.map((s) => ({ name: s.name, level: s.level })),
  };
}
