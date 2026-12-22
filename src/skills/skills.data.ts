import angularIcon from 'devicon/icons/angular/angular-original.svg';
import awsRawSvg from 'devicon/icons/amazonwebservices/amazonwebservices-original.svg?raw';
import dockerIcon from 'devicon/icons/docker/docker-original.svg';
import gitIcon from 'devicon/icons/git/git-original.svg';
import javaIcon from 'devicon/icons/java/java-original.svg';
import javascriptIcon from 'devicon/icons/javascript/javascript-original.svg';
import sqlServerIcon from 'devicon/icons/microsoftsqlserver/microsoftsqlserver-original.svg';
import mysqlRawSvg from 'devicon/icons/mysql/mysql-original.svg?raw';
import postgresqlIcon from 'devicon/icons/postgresql/postgresql-original.svg';
import springIcon from 'devicon/icons/spring/spring-original.svg';
import typescriptIcon from 'devicon/icons/typescript/typescript-original.svg';

import type { SkillsConfig } from './types';

const toSvgDataUri = (svg: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

// Adaptación de iconos oscuros para máximo contraste sobre #000000
const awsDarkIcon = toSvgDataUri(awsRawSvg.replace(/#252f3e/gi, '#ffffff'));
const mysqlVibrantIcon = toSvgDataUri(mysqlRawSvg.replace(/#00618A/gi, '#00B4D8'));

export const SKILLS_DATA: SkillsConfig = {
  handle: '@DixonGuerrero',
  titlePrefix: 'Tech',
  titleAccent: 'Stack.',
  subtitle: 'Junior Backend Developer · 1 año en producción con Java, Spring Boot, SQL y AWS.',
  // Descomenta manualOverall si prefieres fijar el nivel general manualmente:
  // manualOverall: { tier: 'Junior', level: 34 },
  skills: [
    {
      id: 'java',
      name: 'Java',
      level: 50,
      color: '#F89820',
      iconUrl: javaIcon,
    },
    {
      id: 'git',
      name: 'Git',
      level: 46,
      color: '#F05032',
      iconUrl: gitIcon,
    },
    {
      id: 'postgresql',
      name: 'PostgreSQL',
      level: 44,
      color: '#4F80FF',
      iconUrl: postgresqlIcon,
    },
    {
      id: 'spring-boot',
      name: 'Spring Boot',
      level: 42,
      color: '#6DB33F',
      iconUrl: springIcon,
    },
    {
      id: 'mysql',
      name: 'MySQL',
      level: 42,
      color: '#00B4D8',
      iconUrl: mysqlVibrantIcon,
    },
    {
      id: 'sql-server',
      name: 'SQL Server',
      level: 40,
      color: '#FF3B5C',
      iconUrl: sqlServerIcon,
    },
    {
      id: 'javascript',
      name: 'JavaScript',
      level: 34,
      color: '#F7DF1E',
      iconUrl: javascriptIcon,
    },
    {
      id: 'docker',
      name: 'Docker',
      level: 24,
      color: '#2496ED',
      iconUrl: dockerIcon,
    },
    {
      id: 'typescript',
      name: 'TypeScript',
      level: 20,
      color: '#3B82F6',
      iconUrl: typescriptIcon,
    },
    {
      id: 'angular',
      name: 'Angular',
      level: 18,
      color: '#FF2D55',
      iconUrl: angularIcon,
    },
    {
      id: 'aws',
      name: 'AWS',
      level: 15,
      color: '#FF9900',
      iconUrl: awsDarkIcon,
    },
  ],
};
