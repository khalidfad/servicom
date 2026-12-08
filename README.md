# Servicom Admin

Open `index.html` in a browser, or start Apache in XAMPP and visit http://localhost/web/servicom/. The dashboard uses HTML, CSS, and JavaScript. Sample entries load immediately. In local mode, status changes are saved in the browser when local storage is available.

## Connect the mobile app

Serve the dashboard over HTTP or HTTPS and set `entriesUrl` in `config.js` to the authenticated admin endpoint of your mobile app's existing backend. Your mobile app submits entries to that backend, and the dashboard reads the entries from it. Use a same-origin endpoint with your existing admin session. Keep API secrets out of the frontend.

The dashboard expects:

- **GET** to return an object with an `entries` array. Each entry includes `id`, `title`, `category`, `description`, `reporter`, `department`, `status`, and an ISO 8601 `submitted_at` timestamp. Reporter and department may be empty. Return newest entries first.
- **PATCH** to accept `{"id":"SVC-123","status":"Resolved"}` as JSON with the `X-Servicom-Admin: 1` header and return a successful JSON response. Valid statuses are `New`, `In progress`, and `Resolved`. The backend is responsible for authenticating and authorizing these requests.

With an empty endpoint, all screens and filters work with sample data. Live submissions and shared status updates require the mobile app's backend.

## Mobile submission page

Open `mobile.html`, or use **Open submission page** from the admin sidebar. This responsive web page lets people report an issue, share a suggestion, or submit a compliment. It returns a reference after submission.

For local use, serve both pages under the same HTTP or HTTPS origin and open them in the same browser profile. The mobile form stores entries in that browser, and the admin inbox refreshes automatically when a submission arrives in another tab. Different devices each have their own local storage.

For a shared feed across devices, configure both `submissionUrl` and `entriesUrl` in `config.js`. The mobile page sends a JSON POST containing `client_id`, `category`, `title`, `description`, and `reporter`, plus the optional election fields below. Return a successful response with `{"id":"SVC-123"}`. The backend should assign status and submission time, recognize repeat requests using `client_id`, and serve the same records through its authenticated admin endpoint. Keep authentication and request validation on your backend.

## Election feedback and installation

Open `mobile.html` over HTTPS or test on localhost. The public page adapts to phones, tablets and desktops. Use **Install app** when the browser offers it. On iOS, open the page in Safari and select **Add to Home Screen** from the Share menu.

The service worker caches the public feedback page and its assets after the first successful visit. It does not cache feedback API responses or the admin inbox. A live submission needs a connection. If you go offline during entry, keep the page open and reconnect to send your answers.

The election endpoint should accept optional `region`, `local_area`, and `polling_unit` strings and an optional integer `rating` from 1 to 5 along with the existing category, subject, details, and optional reporter name. Include those fields in the admin feed and omit empty optional fields as needed. The dashboard displays an average experience rating from submitted scores. Polling-place feedback should be handled as reports from submitters and reviewed before drawing conclusions.

## Guided reporting and local profiles

The public app opens on report categories. Pick a category, then the polling-place state and local government area. The Federal Capital Territory offers area councils. Back keeps answers while you revise earlier choices. If you are unsure about the area, you can continue and enter the polling-unit name in the details screen.

The optional sign-up and login screens create a profile in this browser. They use a salted password verifier on HTTPS or localhost. Profiles are device-local and do not authenticate requests to a server or control access to feedback. Anyone can report as a guest, and the optional reporter name is independent of the profile.

Nigeria state and local-area names are adapted from [Open Admin Data](https://openadmindata.org/api/ng/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The app groups and sorts the names locally for offline access.

## Sample sign-in details

The local admin sign-in uses username `admin` and password `Admin2026!`. The voter sign-in uses username `voter` and password `Voter2026!`. Use **Fill details** on either screen to insert the matching credentials.

These public sample credentials control the local interface only. With an admin API configured, access is governed by that backend's admin authentication. The voter app still supports guest reporting.

## Tracking reports and replying

Voters can select **Track this report** on their receipt or **Track report** in the header, then enter their reference. In the admin inbox, open the corresponding entry, choose a status, enter a public reply, and select **Publish update**. The tracking screen shows the newest published reply and status. Local tracking only works in the same browser profile and origin as the submission and admin update.

For live tracking, set `trackingUrl` to a dedicated lookup endpoint. The frontend sends a GET request with the `reference` query parameter. Return `{"status":"In progress","reply":"Your report is under review.","updated_at":"2026-12-01T10:00:00Z"}` or 404 for an unknown reference. Use unpredictable references, rate-limit lookups, and return only status, public reply, and update time. Admin GET should include `reply` in each entry. Admin PATCH accepts `id`, `status`, and `reply`, and must save the update atomically with an update timestamp.

The voter home screen offers **Submit a complaint**, **Make an enquiry**, **Track complaints**, and **Give feedback**. Tracking works with the reference from any submission type. The submission endpoint receives `request_type` as `Complaint`, `Enquiry`, or `Feedback`. Include it in admin feed records for the request-type filter. Older records display as Feedback.

## e-Feedback branding and voter support

The public app is e-Feedback, powered by Servicom. The INEC logo is sourced from the [INEC Polling Units Directory](https://www.inecnigeria.org/polling-units). FAQ content is paraphrased from INEC's [voter education FAQ](https://inecnigeria.org/voters/education?tab=faqs), [registration portal](https://cvr.inecnigeria.org/Public/getStarted), and polling-unit directory. The interface takes visual cues from the supplied Behance survey reference.

The built-in assistant matches questions to a reviewed FAQ and links to the official source. It uses local rules and requires no model API. Questions without a clear match invite the voter to ask an agent. An urgent category, explicit urgency control, safety keywords, or a request for a human can open a handoff. Human requests keep the conversation reference and transcript. Agents open the entry in the admin inbox and reply in **Agent conversation**. Urgent requests are marked so staff can identify them in the queue.

With the API settings empty, the conversation and queue work across the voter and admin tabs in the same browser profile. No external service or human is contacted in this mode. Shared operation requires staffed agents and configuring `voterChatUrl` and `adminChatUrl` alongside the existing submission, tracking and admin endpoints.

- Voter chat endpoint accepts GET by `reference` and POST with `{action:"handoff",priority,messages}` or `{action:"message",text}`. With no reference, handoff creates a new inbox entry and an unpredictable reference. With a reference, it attaches to the existing entry. Handoff is idempotent for an existing reference.
- Admin chat endpoint accepts authorized GET by `reference` and POST with `{action:"message",text}`. Both endpoints return `{reference,priority,messages:[{role,text,source}]}` and 404 when a conversation is missing. Assign voter and agent roles on the server. Validate or rederive assistant content, enforce authorization and rate limits, append atomically, and avoid storing sensitive details in request logs.
- The admin feed returns `chat_priority` as `normal` or `urgent` for queued cases. Backend moderation should apply urgent routing server-side as well. The frontend polls open conversations every four seconds when connected and actively viewed.

Open voter support using the floating chat icon in the bottom-right corner.

New browser-local references use request prefixes such as `ENQ`, `CMP`, `FDB`, and `CHT` and four blocks of randomly generated characters. The tracking screen accepts the new format with or without spaces or hyphens and keeps accepting previous references. New receipts can be copied and are recorded in the browser's recent reference list. The list stores reference, request type, and date, and is only available on the same browser profile. The backend owns reference generation in shared mode and should use the same format for new records if desired. Recovering a reference on another device requires a verified account or contact recovery flow on the backend.

The floating assistant answers supported questions locally and asks a clarifying question when it needs more detail. Optionally configure assistantUrl for model-backed topic routing. The endpoint receives a JSON POST with question and up to three recentQuestions and returns a topics array of exact titles from faq.js. The browser displays the approved answers and their sources. Keep provider keys on the server, tell voters how their messages are handled before enabling the endpoint, and rate-limit requests server-side.

## Conversational AI and shared human chat

The JavaScript server in server/index.mjs serves the same HTML app and adds the AI, submission, tracking, inbox, and chat endpoints. It needs Node.js 24 or later. Run the server from a private directory outside any Apache document root. Set EFEEDBACK_ADMIN_PASSWORD (at least 12 characters) and OPENAI_API_KEY in the server process environment. Optionally set EFEEDBACK_DB to a private SQLite path, OPENAI_MODEL to a compatible Responses API model, or PORT to change the default port 8790. Start with node server/index.mjs.

Open http://localhost:8790/mobile.html as the voter and http://localhost:8790/#agents as the agent. Sign in as admin with the password you set. Choose Create agent in the sidebar to create staff logins. Agents use the same sign-in page and can access conversations referred to the queue. Agents cannot create staff accounts. The shared SQLite store lets separate browser profiles see the same reports and chat messages. Voters continue in the same widget after handoff. The admin sends replies from Agent Queue → open the report → Agent conversation. The app checks active chats for updates every four seconds.

The model receives the current message and up to eight recent messages, plus the vetted knowledge catalogue. It answers conversationally and can recommend handoff, but case lookups and urgent routing remain application features. Do not put an API key in config.js. Without a server key, the app uses its built-in voter guidance. To make the service available to other devices, place it behind a configured HTTPS reverse proxy, use access controls and appropriate request limits, and publish a privacy notice explaining model processing and chat retention. The included server binds to loopback by default. Data from a previous browser-only installation stays in that browser and is not automatically imported into SQLite.

OpenAI integration reference: https://developers.openai.com/api/docs/quickstart

The voter interface applies the Nigerian Design System’s Naija Green (#007345), text colour roles, Inter typography and responsive spacing guidance. Inter is served locally with the included SIL Open Font License. Reference: https://www.design.gov.ng/

The Agent Queue sorts open conversations by their original handoff time, newest first, and labels Standard and Urgent requests. Timestamps are displayed in West Africa Time. For older records without a handoff timestamp, it shows the original report submission time.

Set EFEEDBACK_SECURE_COOKIES=1 when the Node server is behind an HTTPS reverse proxy. The live staff login uses an eight-hour session. Agent accounts and passwords are stored server-side, with salted password hashes in SQLite. With XAMPP-only mode, the sample admin can choose Create agent to make browser-local agent accounts. This is for preview use. The shared Node server is required for server-enforced access and accounts across devices.
