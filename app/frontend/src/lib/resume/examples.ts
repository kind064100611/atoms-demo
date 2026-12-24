export interface ExampleRecord {
  id: string;
  name: string;
  role: string;
  /** Complete fictional sample notes, shown as editable text in the notes textarea. */
  text: string;
}

export const EXAMPLES: ExampleRecord[] = [
  {
    id: 'product-manager',
    name: 'Maya Chen',
    role: 'Product Manager, B2B SaaS',
    text: `Maya Chen — Product Manager, B2B SaaS
Contact: maya.chen@example.com

Summary
Product manager with experience in self-serve onboarding, retention and reporting for subscription software. Turns customer interviews and product data into prioritized experiments, and works with design and engineering to ship measurable improvements without expanding scope unnecessarily.

Experience
Product Manager, Birchstone Metrics | Jan 2023–Present
- Own the onboarding and reporting backlog for a B2B analytics product. Interviewed 24 administrators and customer success leads, then mapped where teams stalled between signup, data connection and the first report.
- Redesigned the setup checklist with design and engineering. In a six-week controlled rollout, seven-day activation increased from 42% to 56% among eligible new workspaces. Monitored support contacts and rolled back one tooltip variant that confused returning users.
- Introduced event definitions and a weekly activation dashboard shared by product and customer success. Used it to separate failed data connections from unfinished setup and to prioritize improvements to error messages and recovery paths.

Associate Product Manager, Willowmark Tools | Jul 2020–Dec 2022
- Coordinated roadmaps for dashboard and export features. Turned recurring support requests into requirements, wrote release notes, and organized a 15-customer beta for saved report views.
- Built a feedback intake and triage process with support. Grouped requests by customer problem and added a two-week review cadence so representative issues surfaced ahead of the next planning cycle.

Selected project
Role-based onboarding experiment — defined segments, success metrics and guardrails, maintained a decision log, and documented which hypotheses to revisit after rollout.

Education
B.A., Economics, Foxmere College, 2020.

Skills
Product discovery, roadmap planning, experimentation, SQL, event analytics, backlog prioritization, stakeholder communication.`,
  },
  {
    id: 'full-stack-engineer',
    name: 'Daniel Reyes',
    role: 'Full-Stack Software Engineer',
    text: `Daniel Reyes — Full-Stack Software Engineer
Contact: daniel.reyes@example.com

Summary
Full-stack engineer who builds internal tools and customer-facing workflows with TypeScript, React, Node.js and PostgreSQL. Enjoys owning changes from the data model through rollout, with an emphasis on reliable APIs, testable interfaces and practical observability.

Experience
Software Engineer, Northgrain Systems | Mar 2022–Present
- Developed a customer-facing order tracker and operations dashboard. Added server-side filters, status history and permission checks so different teams could use the same data safely.
- Investigated slow order-history queries. Introduced cursor pagination and an index aligned to the most common filters. Reduced p95 response time from 840 ms to 310 ms under a comparable staging workload.
- Built a retryable background job for CSV exports. Added clear job states and logs without sensitive customer fields, which helped support distinguish a delayed export from a failed job.

Associate Developer, Alderloop Studio | Jun 2020–Feb 2022
- Delivered React components for three client portals, added automated checks for login and navigation, and wrote integration documentation for developers taking over maintenance.
- Worked with a designer to simplify a multi-step order form. Added keyboard navigation, inline validation and draft recovery, then fixed issues reported during usability testing before release.

Selected project
Inventory reconciliation tool — created a review queue for missing and duplicate items, added idempotent retries for imports, and documented a manual recovery path for operations staff.

Education
B.S., Computer Science, Larkridge Institute of Technology, 2020.

Skills
TypeScript, React, Node.js, PostgreSQL, REST APIs, automated testing, GitHub Actions, accessibility, monitoring.`,
  },
  {
    id: 'product-designer',
    name: 'Aisha Morgan',
    role: 'Product Designer',
    text: `Aisha Morgan — Product Designer
Contact: aisha.morgan@example.com

Summary
Product designer with experience improving complex service workflows for first-time and returning users. Combines interviews, usability tests, interaction design and accessibility reviews to turn confusing screens into interfaces that teams can maintain.

Experience
Product Designer, Pebblelane Services | Sep 2022–Present
- Redesigned a mobile account recovery flow after reviewing anonymized support categories and conducting eight usability sessions. Identified ambiguous confirmation screens and steps requiring users to switch context.
- Reduced the main recovery flow from six screens to four. In moderated follow-up testing, 10 of 12 participants completed recovery without help, compared with 6 of 12 in the original-flow test. Documented the sample size and did not treat it as a production conversion result.
- Partnered with engineers to release reusable patterns for form errors, empty states and keyboard focus. Maintained component states and accessibility notes so later screens could use the same patterns consistently.

Junior UX Designer, Fieldline Studio | Jul 2020–Aug 2022
- Supported research synthesis, wireframes and prototype testing for scheduling and request-management products. Wrote handoff notes, reviewed changes in staging and updated shared design files after release.

Selected project
Scheduling redesign — tested three calendar concepts, retained the version that users could understand without direction, and specified loading, empty and timezone states. Ran a final keyboard-only review before handoff.

Education
B.Des., Interaction Design, Meadowfen School of Design, 2020.

Skills
Figma, interaction design, usability testing, interview synthesis, accessibility, design systems, prototyping, responsive design.`,
  },
  {
    id: 'data-analyst',
    name: 'Omar Patel',
    role: 'Data Analyst, Business Operations',
    text: `Omar Patel — Data Analyst, Business Operations
Contact: omar.patel@example.com

Summary
Data analyst who helps operations and finance teams understand performance using repeatable queries, consistent metric definitions and clear dashboards. Comfortable tracing data quality issues back to their source and communicating limitations before people act on a result.

Experience
Data Analyst, Juniperpath Distribution | Feb 2022–Present
- Maintains weekly fulfillment reporting across order, shipment and return data. Standardized how teams count orders split across multiple shipments so weekly totals can be compared reliably.
- Built a SQL model and dashboard for late shipments. Scheduled data refreshes, added anomaly checks and reduced weekly manual reporting work from about five hours to one hour.
- Investigated inconsistent regional return rates. Found that some warehouses recorded exchanges as returns while others did not. Documented the taxonomy, backfilled affected reporting periods and reviewed the corrected calculation with finance.

Reporting Assistant, Stoneharbor Retail | Aug 2019–Jan 2022
- Cleaned store-level performance data, reconciled reports against source records and helped prepare monthly summaries for the merchandising team.
- Replaced a spreadsheet-based promotion review with a reusable notebook and output table. Documented joins, exclusions and periods when a comparison was not meaningful, including stores that opened midway through the review window.

Selected project
Customer cohort retention — produced a monthly comparison by acquisition channel, tested definitions of an active customer and published a concise notes page for decision-makers.

Education
B.S., Statistics, Mossvale University, 2019.

Skills
SQL, Python, spreadsheets, dashboard design, data quality, business metrics, visualization, stakeholder reporting.`,
  },
  {
    id: 'growth-marketer',
    name: 'Sofia Rivera',
    role: 'Growth Marketing Manager',
    text: `Sofia Rivera — Growth Marketing Manager
Contact: sofia.rivera@example.com

Summary
Growth marketer with experience in lifecycle messaging, landing-page testing and measurement for B2B teams. Works across content, sales and product to design clear experiments, improve tracking and focus on outcomes rather than impressions.

Experience
Growth Marketing Specialist, Embertrail Learning | Apr 2022–Present
- Own email lifecycle campaigns and selected acquisition experiments for a training subscription product. Built campaign briefs covering audience, offer, landing page, success metrics and follow-up responsibilities.
- Segmented a generic trial email sequence by customer action. In a six-week test, the share of eligible trial users who booked an introductory session increased from 11% to 16%; tracked unsubscribes to ensure the improvement was not driven by excessive messaging.
- Standardized campaign naming and tracking with sales operations. Added a review checklist for new landing pages and documented how campaign results are attributed across first and later touchpoints.

Marketing Coordinator, Copperfern Media | Jun 2019–Mar 2022
- Supported campaign launches, maintained the editorial calendar, prepared performance summaries and coordinated webinar assets with internal specialists and external speakers.
- Audited underperforming signup pages by reading user feedback and comparing traffic quality. Rewrote page headings and calls to action before testing visual changes, so the team could isolate the role of clearer messaging.

Selected project
Webinar follow-up program — built distinct sequences for attendees and no-shows; worked with sales to remove duplicate outreach and document when a follow-up should be handed off.

Education
B.A., Communications, Redmere College, 2019.

Skills
Lifecycle email, campaign measurement, copywriting, landing-page testing, segmentation, content planning, lead handoff.`,
  },
  {
    id: 'operations-coordinator',
    name: 'Elena Brooks',
    role: 'Supply Chain and Operations Coordinator',
    text: `Elena Brooks — Supply Chain and Operations Coordinator
Contact: elena.brooks@example.com

Summary
Operations coordinator with experience in inventory accuracy, purchase-order follow-up and daily reporting. Builds practical routines that make exceptions visible and improve coordination between warehouses, suppliers, finance and customer service teams.

Experience
Operations Coordinator, Flintdock Supply | May 2021–Present
- Tracks supplier orders and inbound inventory for two distribution sites. Maintains an exceptions log covering late items, mismatched quantities and delivery appointments, with clear follow-up owners.
- Introduced a cycle-count schedule for fast-moving items. Average inventory record accuracy on the pilot assortment improved from 91% to 97% over four monthly audits. Logged adjustments and reviewed recurring discrepancies with site leads.
- Mapped the escalation process for overdue purchase orders. Agreed on daily review thresholds with purchasing and customer service so customer commitments reflected realistic delivery dates.

Logistics Assistant, Bluewillow Goods | Aug 2018–Apr 2021
- Coordinated delivery appointments, checked shipment records against packing lists and prepared a daily handover with pending orders and exceptions.
- Created a simple reference guide for damaged-item processing and reviewed it with floor staff. Recorded feedback from both shifts to make sure the checklist was useful outside the original pilot team.

Selected project
Supplier lead-time tracker — reconciled promised and actual arrival dates for repeat orders, flagged unusually variable items and gave purchasing a monthly summary for supplier review.

Education
Associate degree, Business Operations, Cedarfield College, 2018.

Skills
Inventory control, spreadsheets, purchase-order tracking, supplier communication, process documentation, reconciliation, shipment scheduling.`,
  },
  {
    id: 'learning-designer',
    name: 'Marcus Lee',
    role: 'Learning and Development Specialist',
    text: `Marcus Lee — Learning and Development Specialist
Contact: marcus.lee@example.com

Summary
Learning designer and facilitator who builds practical training for distributed teams. Uses task analysis, short practice activities and feedback to replace passive slide decks with learning that staff can apply during their day-to-day work.

Experience
Learning Designer, Oaksignal Services | Jan 2022–Present
- Designs onboarding for customer operations staff. Interviewed supervisors and recent hires to identify the tasks that required the most coaching, then designed short modules around representative cases.
- Rebuilt a lecture-based onboarding course into four guided workshops with checklists and hands-on practice. In the initial two cohorts, first-attempt scores on the knowledge check averaged 84%, compared with 71% in the preceding two cohorts.
- Built a facilitator guide and reusable activity templates, coached other facilitators and organized feedback after each cohort so materials improved without relying on one instructor.

Training Coordinator, Bridgefern Center | Sep 2018–Dec 2021
- Scheduled workshops, supported instructors, maintained learning records and prepared progress summaries for managers across multiple locations.
- Helped convert in-person workshops into accessible remote sessions. Added captions to recorded introductions, redesigned group exercises for smaller online teams and provided downloadable alternatives for learners with connection issues.

Selected project
Knowledge-base writing workshop — developed practice prompts, a simple review rubric, and examples showing how to turn common support questions into concise, searchable articles.

Education
B.A., Education Studies, Fernbank College, 2018.

Skills
Instructional design, facilitation, onboarding, learning management systems, accessibility, evaluation, documentation.`,
  },
  {
    id: 'customer-success-manager',
    name: 'Priya Shah',
    role: 'Customer Success Manager, B2B Software',
    text: `Priya Shah — Customer Success Manager, B2B Software
Contact: priya.shah@example.com

Summary
Customer success manager who helps software customers turn initial setup into ongoing use. Experienced in onboarding, adoption reviews, renewal preparation and translating common customer pain points into useful product feedback.

Experience
Customer Success Manager, Riverfold Workspace | Jun 2022–Present
- Supports a portfolio of 34 small-business accounts. Runs kickoff calls, agrees on onboarding milestones and leads regular reviews with administrators and account owners.
- Introduced a shared onboarding plan that made outstanding setup tasks visible to both parties. For accounts using the plan, the median time to first completed workflow fell from 19 to 13 days over two quarters.
- Developed a simple adoption review using feature usage and recurring support topics. Escalated issues with clear examples, checked progress with product and engineering, and reported outcomes back to affected customers.

Customer Support Specialist, Lanternridge App Co. | Jul 2019–May 2022
- Investigated account, permission and billing questions. Reproduced product issues before escalation and wrote knowledge-base articles for common setup problems.
- Worked with the training team to improve help-center navigation. Mapped frequent support questions to existing articles, rewrote unclear titles and moved high-priority setup guidance into the onboarding sequence.

Selected project
Renewal readiness guide — separated usage signals from contract steps and built a standard review agenda that helped account teams surface risks before renewal discussions.

Education
B.A., Business Administration, Hillbrook College, 2019.

Skills
Onboarding, account planning, adoption reporting, customer communication, renewal preparation, help-center content, issue escalation.`,
  },
  {
    id: 'nonprofit-program-coordinator',
    name: 'Lucas Bennett',
    role: 'Nonprofit Program Coordinator',
    text: `Lucas Bennett — Nonprofit Program Coordinator
Contact: lucas.bennett@example.com

Summary
Program coordinator with experience organizing community workshops, supporting volunteers and reporting participation to funders. Builds reliable schedules, removes barriers for attendees and maintains simple systems that staff and volunteers can use consistently.

Experience
Program Coordinator, Meadowline Community Hub | Feb 2021–Present
- Coordinates a calendar of digital-skills workshops across three community sites. Handles room bookings, instructor communication, signups and accommodation requests.
- Designed a new registration and reminder process with multilingual copy reviewed by community volunteers. Attendance rose from 62% to 76% of registrations across two comparable workshop terms.
- Built a shared volunteer roster and orientation guide. Defined responsibilities for setup, participant support and follow-up, and introduced a weekly check-in for recurring issues.

Community Outreach Assistant, Harborfern Resource Network | Jun 2018–Jan 2021
- Supported event logistics, maintained partner contact lists and prepared basic participation reports from anonymized attendance records.
- Coordinated outreach with neighborhood groups to pilot a weekend workshop series. Gathered attendee feedback and used it to recommend adjustments to session times and travel information.

Selected project
Small-grant reporting package — assembled attendance, completion and aggregated feedback for a program review. Added a short methodology note so funders could distinguish repeat visits from new participants without using personal details.

Education
B.A., Sociology, Silvergrove College, 2018.

Skills
Program planning, volunteer coordination, event logistics, participant communication, accessible event design, spreadsheets, grant reporting.`,
  },
  {
    id: 'graduate-environmental-analyst',
    name: 'Nora Kim',
    role: 'Junior Environmental Data Analyst',
    text: `Nora Kim — Junior Environmental Data Analyst
Contact: nora.kim@example.com

Summary
Recent environmental science graduate with project experience in GIS, water-quality monitoring and reproducible data analysis. Comfortable cleaning field datasets, building maps, and explaining uncertainties to people without a technical background. No formal employment history; use the projects and fieldwork below as the main experience section.

Education
B.S., Environmental Science, Brookhaven Institute, 2025. Relevant study: GIS, applied statistics, hydrology, field methods, and environmental policy.

Selected projects and fieldwork
Stormwater monitoring capstone | Sep 2024–May 2025
- Worked in a four-student team collecting water-quality readings at eight sampling sites. Owned data checks, including identifying missing readings, reconciling date and site labels, and keeping a record of excluded measurements.
- Built a repeatable Python notebook to compare measurements before and after rainfall, and created a GIS map showing sampling points and surrounding land use. Presented findings with limitations; did not claim the observed patterns proved causation.

Urban tree canopy study | Jan–May 2024
- Compared canopy coverage across neighborhoods using an open tree inventory and census boundaries. Documented where incomplete tree counts limited comparisons and shared a reproducible map-making guide with classmates.

Community shoreline survey, volunteer | Jun–Aug 2024
- Logged weekly litter counts and survey conditions. Helped adapt the field checklist so volunteers recorded consistent units and could report missing or unusual observations.

Selected achievement
Presented the capstone at the department's student showcase. Produced a one-page brief explaining the monitoring design, weather-related gaps and two suggestions for follow-up sampling.

Skills
QGIS, Python, spreadsheets, field sampling, data cleaning, mapping, basic statistics, technical writing.`,
  },
];

export const EXAMPLES_BY_ID: Map<string, ExampleRecord> = new Map(EXAMPLES.map((example) => [example.id, example]));

interface StoredQueue {
  order: string[];
  pos: number;
}

const QUEUE_KEY = 'draftline:example-queue';

let memoryQueue: StoredQueue | null = null;

function isValidQueue(value: unknown): value is StoredQueue {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { order?: unknown; pos?: unknown };
  if (!Array.isArray(candidate.order) || typeof candidate.pos !== 'number') return false;
  if (!Number.isInteger(candidate.pos) || candidate.pos < 0) return false;
  if (candidate.order.length !== EXAMPLES.length) return false;
  const seen = new Set<string>();
  for (const id of candidate.order) {
    if (typeof id !== 'string' || !EXAMPLES_BY_ID.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

function readQueue(): StoredQueue | null {
  try {
    const raw = window.sessionStorage.getItem(QUEUE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isValidQueue(parsed)) return parsed;
    }
  } catch {
    /* session storage unavailable or corrupt */
  }
  return memoryQueue;
}

function writeQueue(queue: StoredQueue) {
  memoryQueue = queue;
  try {
    window.sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    /* session storage unavailable; keep the queue in memory */
  }
}

function shuffle(ids: string[]): string[] {
  const next = [...ids];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/**
 * Return the next example ID from the session's shuffled queue and advance it.
 * Every example appears once per cycle; a new cycle never starts with the previous cycle's last ID.
 */
export function takeNextExampleId(): string {
  const allIds = EXAMPLES.map((example) => example.id);
  let queue = readQueue();

  if (!queue) {
    queue = { order: shuffle(allIds), pos: 0 };
  }

  if (queue.pos >= queue.order.length) {
    const previousLast = queue.order[queue.order.length - 1];
    let order = shuffle(allIds);
    let attempts = 0;
    while (order[0] === previousLast && attempts < 20) {
      order = shuffle(allIds);
      attempts += 1;
    }
    if (order[0] === previousLast) {
      [order[0], order[1]] = [order[1], order[0]];
    }
    queue = { order, pos: 0 };
  }

  const id = queue.order[queue.pos];
  writeQueue({ order: queue.order, pos: queue.pos + 1 });
  return id;
}
