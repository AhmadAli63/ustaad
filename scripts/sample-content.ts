/**
 * SYNTHETIC sample material for the demo. Written for this project; NOT real past papers of any teacher or university.
 * Every title carries "Sample (synthetic)".
 */
export type SampleMaterial = {
  courseCode: string;
  kind: 'past_paper' | 'notes' | 'quiz';
  examType?: 'midterm' | 'final' | 'quiz';
  year?: number;
  term?: string;
  title: string;
  text: string;
};

export const sampleMaterials: SampleMaterial[] = [
  {
    courseCode: 'CSC336',
    kind: 'past_paper',
    examType: 'midterm',
    year: 2024,
    term: 'Fall',
    title: 'Sample Midterm 2024 (synthetic)',
    text: `# Web Technologies — Sample Midterm 2024 (synthetic)
Total marks: 30. Time: 75 minutes.

Q1. (5 marks) Describe the complete HTTP request/response cycle when a user types a URL into the browser. Mention DNS lookup, TCP connection, the request line, headers, and the status line of the response.

Q2. (5 marks) Explain the difference between the GET and POST methods. Which one is idempotent and why does that matter for browser refresh and caching?

Q3. (6 marks) What is a RESTful API? Design REST endpoints (method + path) for a "courses" resource that supports listing, creating, reading one, updating and deleting. Give one appropriate status code for each.

Q4. (6 marks) Using CSS Flexbox, write the CSS to centre a card horizontally and vertically inside a full-height page. Then explain how justify-content and align-items differ.

Q5. (8 marks) Explain the JavaScript event loop. Predict the output order of console.log("A"); setTimeout(() => console.log("B"), 0); Promise.resolve().then(() => console.log("C")); console.log("D"); and justify your answer using the microtask and macrotask queues.`,
  },
  {
    courseCode: 'CSC336',
    kind: 'past_paper',
    examType: 'midterm',
    year: 2025,
    term: 'Fall',
    title: 'Sample Midterm 2025 (synthetic)',
    text: `# Web Technologies — Sample Midterm 2025 (synthetic)
Total marks: 30.

Q1. (5 marks) List five common HTTP status codes from different classes (2xx, 3xx, 4xx, 5xx) and explain when a server should return each.

Q2. (6 marks) Compare CSS Grid and Flexbox. Write a CSS Grid layout for a page with a header, a sidebar, a main area and a footer.

Q3. (5 marks) What are semantic HTML elements? Rewrite a layout built from div tags using header, nav, main, article and footer, and explain how this helps accessibility.

Q4. (6 marks) Explain the difference between callbacks, promises and async/await. Convert a nested callback that reads two files in sequence into async/await code.

Q5. (8 marks) Design a REST API for a library system with books and members. Show the routes, request bodies and how you would return validation errors in JSON.`,
  },
  {
    courseCode: 'CSC336',
    kind: 'past_paper',
    examType: 'final',
    year: 2025,
    term: 'Fall',
    title: 'Sample Final 2025 (synthetic)',
    text: `# Web Technologies — Sample Final 2025 (synthetic)
Total marks: 50. Time: 3 hours.

Q1. (8 marks) Explain the React component lifecycle in terms of hooks. When does useEffect run, what does its cleanup function do, and why does the dependency array matter? Give an example that fetches data when a userId prop changes.

Q2. (6 marks) What is the difference between props and state in React? Explain lifting state up with an example of two sibling components that share a counter.

Q3. (8 marks) Build an Express.js server with a middleware that logs each request, a route GET /api/courses that returns JSON, and an error-handling middleware. Explain the order in which middleware runs.

Q4. (8 marks) Design a MongoDB schema for a course portal with students, courses and enrollments. Discuss embedding versus referencing for enrollments and justify your choice.

Q5. (8 marks) Explain how JSON Web Tokens (JWT) are used for authentication. Describe the header, payload and signature, and compare storing the token in an httpOnly cookie versus localStorage with respect to XSS.

Q6. (6 marks) What are WebSockets? Explain how they differ from HTTP polling and give a use case such as a live chat. Outline the handshake.

Q7. (6 marks) Explain Cross-Site Scripting (XSS) and Cross-Site Request Forgery (CSRF). Give one defence for each, and explain what CORS does and does not protect against.`,
  },
  {
    courseCode: 'CSC336',
    kind: 'quiz',
    examType: 'quiz',
    year: 2025,
    term: 'Fall',
    title: 'Sample Quiz 1 2025 (synthetic)',
    text: `# Web Technologies — Sample Quiz 1 (synthetic)
Q1. (2 marks) Which HTTP method is used to partially update a resource? (a) PUT (b) PATCH (c) POST (d) GET
Q2. (2 marks) Which status code means "Not Found"? (a) 401 (b) 403 (c) 404 (d) 500
Q3. (2 marks) In Flexbox, which property sets the main axis direction? (a) align-items (b) flex-direction (c) flex-wrap (d) justify-content
Q4. (2 marks) What does the "S" in HTTPS provide? (a) Speed (b) Security through TLS encryption (c) Sessions (d) Streaming
Q5. (2 marks) Which HTML element is the most semantic for site navigation links? (a) div (b) section (c) nav (d) span`,
  },
  {
    courseCode: 'CSC336',
    kind: 'quiz',
    examType: 'quiz',
    year: 2025,
    term: 'Fall',
    title: 'Sample Quiz 2 2025 (synthetic)',
    text: `# Web Technologies — Sample Quiz 2 (synthetic)
Q1. (2 marks) Which React hook stores local component state? (a) useEffect (b) useState (c) useRef (d) useMemo
Q2. (2 marks) In Express, what does next() do inside a middleware? (a) Ends the response (b) Passes control to the next middleware (c) Restarts the server (d) Parses JSON
Q3. (2 marks) Which part of a JWT is used to verify it has not been tampered with? (a) Header (b) Payload (c) Signature (d) Issuer
Q4. (2 marks) In MongoDB, which method inserts one document? (a) insertOne (b) addOne (c) push (d) createRow
Q5. (2 marks) Which cookie flag stops JavaScript from reading the cookie? (a) Secure (b) SameSite (c) HttpOnly (d) Domain`,
  },
  {
    courseCode: 'CSC336',
    kind: 'notes',
    title: 'Notes: HTTP and REST (Sample, synthetic)',
    text: `# HTTP and REST (sample notes, synthetic)

## The request/response cycle
A browser sends an HTTP request made of a request line (method, path, version), headers and an optional body. The server replies with a status line (version, status code, reason), headers and a body. HTTP is stateless: each request carries everything the server needs, so state is kept with cookies or tokens.

## Methods and idempotency
GET reads, POST creates, PUT replaces, PATCH partially updates and DELETE removes. GET, PUT and DELETE are idempotent: repeating them has the same effect as doing them once. POST is not idempotent, which is why browsers warn before re-submitting a form.

## Status codes
2xx success (200 OK, 201 Created, 204 No Content). 3xx redirection (301, 304 Not Modified). 4xx client errors (400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 409 Conflict). 5xx server errors (500, 503).

## REST design
Resources are nouns in the path: /courses, /courses/:id. The method expresses the action. Use plural nouns, nest only one level (/courses/:id/materials), return JSON with consistent error objects, and version the API when breaking changes are needed.`,
  },
  {
    courseCode: 'CSC336',
    kind: 'notes',
    title: 'Notes: CSS Layout and React Hooks (Sample, synthetic)',
    text: `# CSS Layout and React Hooks (sample notes, synthetic)

## Flexbox
Flexbox lays items out along one axis. flex-direction sets the main axis; justify-content aligns along the main axis; align-items aligns along the cross axis. To centre something: display:flex; justify-content:center; align-items:center; min-height:100vh.

## Grid
CSS Grid is two-dimensional. grid-template-columns and grid-template-rows define tracks, and grid-template-areas names regions such as "header header" "sidebar main" "footer footer". Use Grid for page layout and Flexbox for components inside it.

## React state and props
Props are read-only inputs passed from parent to child. State is data a component owns and changes with a setter. When two siblings need the same data, lift the state up to their closest common parent and pass it down as props.

## Hooks
useState returns [value, setValue]. useEffect runs after render; its dependency array controls when it re-runs, and the function it returns is the cleanup, which runs before the next effect and on unmount. useRef keeps a mutable value without re-rendering. useMemo and useCallback memoize values and functions.`,
  },
  {
    courseCode: 'CSC336',
    kind: 'notes',
    title: 'Notes: Node, Express, MongoDB, JWT and WebSockets (Sample, synthetic)',
    text: `# Server side (sample notes, synthetic)

## Node.js and Express
Node runs JavaScript on the server with a single-threaded event loop and non-blocking I/O. Express builds web servers from middleware: functions (req, res, next) that run in the order they are registered. Call next() to pass control on; an error-handling middleware has four arguments (err, req, res, next) and is registered last.

## MongoDB data modelling
MongoDB stores JSON-like documents in collections. Embed data that is read together and bounded in size (an address inside a user). Reference data that grows without bound or is shared (enrollments linking students and courses). Index the fields you filter on.

## Authentication with JWT
A JWT has three base64url parts: header (algorithm), payload (claims such as sub and exp) and signature. The server signs it with a secret; on each request it verifies the signature and expiry. Storing it in an httpOnly, Secure, SameSite cookie keeps it away from JavaScript, which limits the damage of XSS; CSRF is then handled with SameSite and CSRF tokens.

## WebSockets
A WebSocket starts as an HTTP request with an Upgrade header and then becomes a persistent, full-duplex connection. It suits chat, live dashboards and multiplayer games, where polling would waste requests and add delay.

## Security
XSS injects scripts into pages; defend by escaping output and using a Content-Security-Policy. CSRF tricks a logged-in browser into sending a request; defend with SameSite cookies and CSRF tokens. CORS is a browser rule about which origins may read responses; it does not stop requests from being sent.`,
  },
  {
    courseCode: 'CSC323',
    kind: 'past_paper',
    examType: 'final',
    year: 2025,
    term: 'Fall',
    title: 'Sample OS Final 2025 (synthetic)',
    text: `# Operating Systems — Sample Final 2025 (synthetic)

Q1. (8 marks) Four processes each hold one resource and wait for a resource held by the next process in a circle. Explain why none of them can ever proceed, list the four necessary conditions for this situation, and describe one way to prevent it.

Q2. (8 marks) Apply the Banker's algorithm to the given allocation and maximum matrices to decide whether the system is in a safe state, and find a safe sequence if one exists.

Q3. (6 marks) Compare FCFS, SJF and Round Robin CPU scheduling using the given burst times. Draw Gantt charts and compute average waiting time.

Q4. (6 marks) Explain the critical-section problem and show how a semaphore solves the producer-consumer problem with a bounded buffer.

Q5. (6 marks) Explain paging with a page table, and compute the number of page faults for FIFO and LRU with the given reference string and three frames.`,
  },
];
