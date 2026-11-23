/**
 * Editable seed data. Placeholder teachers ("Teacher A", ...) are meant to be renamed by a human.
 * Exam dates are relative to "now" so the demo always has upcoming exams.
 */
export const university = {
  name: process.env.SEED_UNIVERSITY_NAME ?? 'Demo University',
  slug: 'demo-university',
  emailDomains: [process.env.SEED_UNIVERSITY_EMAIL_DOMAIN ?? 'example.edu.pk'],
  city: 'Lahore',
};

export const department = { name: 'Department of Computer Science', slug: 'cs' };
export const degree = { name: 'BS Software Engineering', code: 'BSE', totalSemesters: 8 };
export const semesterLabel = 'Fall 2026';
export const section = 'FA24-BSE-C';
export const semester = 5;

export type SeedCourse = {
  code: string;
  title: string;
  creditHours: number;
  description: string;
  topics: string[];
  teacher: { name: string; title: string; bio?: string };
  /** days from now */
  midtermIn: number;
  finalIn: number;
  quizzesIn: number[];
};

export const courses: SeedCourse[] = [
  {
    code: 'CSC336',
    title: 'Web Technologies',
    creditHours: 3,
    description: 'Client and server web development: HTTP, HTML/CSS, JavaScript, React, Node/Express, databases and security.',
    topics: [
      'HTTP and the request/response cycle',
      'REST APIs',
      'HTML semantics and forms',
      'CSS layout (Flexbox and Grid)',
      'JavaScript async and the event loop',
      'DOM manipulation and events',
      'React components and props',
      'React hooks and state',
      'Node.js and Express',
      'MongoDB and data modelling',
      'Authentication, sessions and JWT',
      'WebSockets and real-time apps',
      'Web security (XSS, CSRF, CORS)',
    ],
    teacher: { name: 'Rana Ajmal', title: 'Sir', bio: 'Teaches Web Technologies.' },
    midtermIn: -30,
    finalIn: 24,
    quizzesIn: [6, 16],
  },
  {
    code: 'CSC323',
    title: 'Operating Systems',
    creditHours: 3,
    description: 'Processes, threads, scheduling, synchronization, deadlocks, memory management, file systems.',
    topics: [
      'Processes and process states',
      'Threads and concurrency',
      'CPU scheduling algorithms',
      'Process synchronization',
      'Semaphores and monitors',
      'Deadlocks',
      'Memory management and paging',
      'Virtual memory and page replacement',
      'File systems',
      'Disk scheduling',
      'I/O systems',
    ],
    teacher: { name: 'Teacher A', title: 'Dr.' },
    midtermIn: -28,
    finalIn: 26,
    quizzesIn: [9],
  },
  {
    code: 'CSC371',
    title: 'Database Systems',
    creditHours: 3,
    description: 'Relational model, SQL, ER modelling, normalization, transactions, indexing.',
    topics: [
      'Relational model',
      'ER modelling',
      'Relational algebra',
      'SQL queries and joins',
      'Normalization (1NF to BCNF)',
      'Functional dependencies',
      'Transactions and ACID',
      'Concurrency control',
      'Indexing and B+ trees',
      'Query optimization',
      'NoSQL overview',
    ],
    teacher: { name: 'Teacher B', title: 'Ms.' },
    midtermIn: -29,
    finalIn: 28,
    quizzesIn: [4, 18],
  },
  {
    code: 'CSC354',
    title: 'Software Design and Architecture',
    creditHours: 3,
    description: 'Design principles, UML, design patterns and architectural styles.',
    topics: [
      'Software design principles',
      'SOLID principles',
      'UML class diagrams',
      'UML sequence diagrams',
      'Creational design patterns',
      'Structural design patterns',
      'Behavioral design patterns',
      'Layered architecture',
      'MVC and MVVM',
      'Microservices architecture',
      'Event-driven architecture',
    ],
    teacher: { name: 'Teacher C', title: 'Sir' },
    midtermIn: -27,
    finalIn: 30,
    quizzesIn: [11],
  },
  {
    code: 'CSC339',
    title: 'Computer Networks',
    creditHours: 3,
    description: 'Layered models, application, transport, network and link layers.',
    topics: [
      'OSI and TCP/IP models',
      'Application layer protocols',
      'DNS',
      'Transport layer: TCP and UDP',
      'TCP congestion control',
      'IP addressing and subnetting',
      'Routing algorithms',
      'Link layer and Ethernet',
      'Wireless networks',
      'Network security basics',
    ],
    teacher: { name: 'Teacher D', title: 'Dr.' },
    midtermIn: -26,
    finalIn: 27,
    quizzesIn: [8],
  },
];

export const users = [
  { name: 'Admin', email: 'admin@demo.local', role: 'admin' as const },
  { name: 'Ahmad Ali', email: 'student@demo.local', role: 'student' as const, regNo: 'FA24-BSE-012' },
  { name: 'Moderator', email: 'moderator@demo.local', role: 'moderator' as const },
];
export const SEED_PASSWORD = 'Password123!';

/** 10 resources for Web Technologies. URLs are placeholders unless YOUTUBE_API_KEY is set (then real search). */
export const resourceTopics = [
  'HTTP and the request/response cycle',
  'REST APIs',
  'CSS layout (Flexbox and Grid)',
  'JavaScript async and the event loop',
  'React components and props',
  'React hooks and state',
  'Node.js and Express',
  'MongoDB and data modelling',
  'Authentication, sessions and JWT',
  'WebSockets and real-time apps',
];
