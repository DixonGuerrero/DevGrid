import angularIcon from 'devicon/icons/angular/angular-original.svg';
import awsLightIcon from 'devicon/icons/amazonwebservices/amazonwebservices-original.svg';
import awsRawSvg from 'devicon/icons/amazonwebservices/amazonwebservices-original.svg?raw';
import dockerIcon from 'devicon/icons/docker/docker-original.svg';
import gitIcon from 'devicon/icons/git/git-original.svg';
import javaIcon from 'devicon/icons/java/java-original.svg';
import javascriptIcon from 'devicon/icons/javascript/javascript-original.svg';
import sqlServerIcon from 'devicon/icons/microsoftsqlserver/microsoftsqlserver-original.svg';
import mysqlLightIcon from 'devicon/icons/mysql/mysql-original.svg';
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
      lightColor: '#EA7C00',
      iconUrl: javaIcon,
    },
    {
      id: 'git',
      name: 'Git',
      level: 46,
      color: '#F05032',
      lightColor: '#DF3F20',
      iconUrl: gitIcon,
    },
    {
      id: 'postgresql',
      name: 'PostgreSQL',
      level: 44,
      color: '#4F80FF',
      lightColor: '#336791',
      iconUrl: postgresqlIcon,
    },
    {
      id: 'spring-boot',
      name: 'Spring Boot',
      level: 42,
      color: '#6DB33F',
      lightColor: '#589C2B',
      iconUrl: springIcon,
    },
    {
      id: 'mysql',
      name: 'MySQL',
      level: 42,
      color: '#00B4D8',
      lightColor: '#00758F',
      iconUrl: mysqlVibrantIcon,
      lightIconUrl: mysqlLightIcon,
    },
    {
      id: 'sql-server',
      name: 'SQL Server',
      level: 40,
      color: '#FF3B5C',
      lightColor: '#CC2927',
      iconUrl: sqlServerIcon,
    },
    {
      id: 'javascript',
      name: 'JavaScript',
      level: 34,
      color: '#F7DF1E',
      lightColor: '#D4A000',
      iconUrl: javascriptIcon,
    },
    {
      id: 'docker',
      name: 'Docker',
      level: 24,
      color: '#2496ED',
      lightColor: '#0D78D1',
      iconUrl: dockerIcon,
    },
    {
      id: 'typescript',
      name: 'TypeScript',
      level: 20,
      color: '#3B82F6',
      lightColor: '#2563EB',
      iconUrl: typescriptIcon,
    },
    {
      id: 'angular',
      name: 'Angular',
      level: 18,
      color: '#FF2D55',
      lightColor: '#DD0031',
      iconUrl: angularIcon,
    },
    {
      id: 'aws',
      name: 'AWS',
      level: 15,
      color: '#FF9900',
      lightColor: '#E07B00',
      iconUrl: awsDarkIcon,
      lightIconUrl: awsLightIcon,
    },
  ],
};
