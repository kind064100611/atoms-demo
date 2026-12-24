import { SampleCardData } from './types';

export const SAMPLE_DISCLAIMER = 'Public biography sample · Unofficial and not endorsed';

export const SAMPLE_CARDS: SampleCardData[] = [
  {
    id: 'musk',
    persons: 'Elon Musk',
    layout: 'modern',
    resume: {
      name: 'Elon Musk',
      headline: 'Technology Founder',
      summary:
        'Technology executive and entrepreneur whose career spans internet services, electronic payments, electric vehicles, and space transportation. Selected work covers the transition from early commercial software to businesses that build and operate physical products.',
      experience: [
        {
          org: 'Tesla',
          role: 'Chief Executive Officer',
          meta: 'appointed October 2008',
          text: "Joined the board in April 2004 and took on the chief executive role in 2008. The company's work includes passenger electric vehicles, charging infrastructure, and energy storage products.",
        },
        {
          org: 'SpaceX',
          role: 'Founder, Chief Executive Officer and Chief Technology Officer',
          meta: '2002',
          text: 'Founded the space transportation company and held both executive and technical leadership roles. Its launch and spacecraft programs include Falcon 9 and Dragon.',
        },
        {
          org: 'PayPal',
          role: 'Co-founder',
          meta: 'early career',
          text: 'Helped establish the electronic payments business that eBay acquired in October 2002.',
        },
        {
          org: 'Zip2',
          role: 'Co-founder',
          meta: 'early career',
          text: 'Built an internet software and services business that Compaq acquired in March 1999.',
        },
      ],
      education: [
        { institution: 'University of Pennsylvania', detail: 'B.A., Physics.' },
        { institution: 'Wharton School, University of Pennsylvania', detail: 'B.S., Business.' },
      ],
      achievements: [
        {
          date: '2006',
          title: 'Tesla strategy',
          text: 'Published a plan that proposed starting with a sports car and using that work to develop progressively more affordable electric vehicles.',
        },
        {
          date: '2017',
          title: 'Model 3',
          text: 'Tesla began delivering the Model 3, a step toward its lower-priced vehicle strategy.',
        },
        {
          date: '2020',
          title: 'Commercial crew',
          text: 'SpaceX and NASA launched the Demo-2 crewed test flight using Falcon 9 and Crew Dragon.',
        },
      ],
    },
    sources: [
      {
        label: 'Tesla annual filing',
        url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465926053166/tm2611837d1_10ka.htm',
      },
      { label: 'Tesla 2006 strategy', url: 'https://www.tesla.com/fr_ma/secret-master-plan' },
      {
        label: 'Tesla 2017 annual report',
        url: 'https://www.sec.gov/Archives/edgar/data/1318605/000156459018002956/tsla-10k_20171231.htm',
      },
      {
        label: 'NASA Demo-2',
        url: 'https://www.nasa.gov/news-release/nasa-astronauts-launch-from-america-in-historic-test-flight-of-spacex-crew-dragon/',
      },
    ],
    portrait: {
      src: '/assets/portraits/elon-musk.jpg',
      credit: 'The Royal Society; photo source credits Debbie Rowe',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Elon_Musk,_2018_(cropped).jpg',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
      cropNote: 'Resized for web display; no cropping.',
    },
  },
  {
    id: 'zuckerberg',
    persons: 'Mark Zuckerberg',
    layout: 'editorial',
    resume: {
      name: 'Mark Zuckerberg',
      headline: 'Product Founder',
      summary:
        'Consumer technology founder and chief executive. Co-founded Facebook and leads product strategy at Meta, whose businesses span social networking, messaging, and immersive computing.',
      experience: [
        {
          org: 'Facebook',
          role: 'Co-founder and Chief Executive Officer',
          meta: 'from 2004',
          text: 'Co-founded and launched the social networking service in 2004 while at Harvard. Continued leading the business after moving to California and as the product expanded beyond its early college audience.',
        },
        {
          org: 'Facebook / Meta',
          role: 'Chair of the Board',
          meta: 'from 2012',
          text: 'Assumed the board chair role alongside the chief executive role, combining board leadership with executive responsibilities.',
        },
        {
          org: 'Meta',
          role: 'Chief Executive Officer under the Meta name',
          meta: 'from 2021',
          text: 'Introduced the new company brand at Connect. The corporate name changed while Facebook continued as a product within a wider family of apps and technologies.',
        },
      ],
      education: [
        {
          institution: 'Harvard University',
          detail: 'Studied computer science before relocating to California. No earned degree is claimed.',
        },
      ],
      achievements: [
        {
          date: '2004',
          title: 'Facebook launch',
          text: 'The founding team launched a social network that began on campus and later expanded to audiences worldwide.',
        },
        {
          date: '2006',
          title: 'News Feed',
          text: "Facebook introduced a feed of activity from people's connections, changing how updates appeared within the product.",
        },
        {
          date: '2012 and 2014',
          title: 'Product portfolio',
          text: "Facebook announced acquisitions of Instagram and WhatsApp, respectively, expanding the company's photo-sharing and messaging products.",
        },
        {
          date: '2021',
          title: 'Company rebrand',
          text: "Announced Meta as the umbrella brand at the company's Connect event.",
        },
      ],
    },
    sources: [
      { label: 'Meta leadership biography', url: 'https://www.meta.com/about/leadership/mark-zuckerberg/' },
      {
        label: 'Meta proxy statement',
        url: 'https://www.sec.gov/Archives/edgar/data/1326801/000162828026025532/meta-20260416.htm',
      },
      { label: 'Company history', url: 'https://www.meta.com/about/company-info/' },
      {
        label: 'Meta brand announcement',
        url: 'https://about.fb.com/news/2021/10/facebook-company-is-now-meta/',
      },
    ],
    portrait: {
      src: '/assets/portraits/mark-zuckerberg.jpg',
      credit: 'Anthony Quintano',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Mark_Zuckerberg_F8_2018_Keynote_(26967376237).jpg',
      license: 'CC BY 2.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
      cropNote: 'Cropped tightly around the face at the left of the original photo and resized for web display.',
    },
  },
  {
    id: 'trump',
    persons: 'Donald J. Trump',
    layout: 'classic',
    resume: {
      name: 'Donald J. Trump',
      headline: 'Public Office and Business',
      summary:
        'Business executive and television host who entered elected office after a career in real estate development. Served as the 45th president of the United States and began a second, nonconsecutive term as the 47th president in January 2025.',
      experience: [
        {
          org: 'United States',
          role: '47th President',
          meta: 'inaugurated January 2025',
          text: 'Returned to federal executive office after the 2024 election.',
        },
        {
          org: 'United States',
          role: '45th President',
          meta: '2017–2021',
          text: 'Held the first of two nonconsecutive terms. Signed federal tax legislation and nominated three Supreme Court justices during the term.',
        },
        {
          org: 'The Apprentice',
          role: 'Host and Producer',
          meta: '2004–2015',
          text: 'Hosted and produced the business-competition television program after becoming a public figure in real estate.',
        },
        {
          org: 'Real Estate Development',
          role: 'New York, pre-presidency',
          meta: '',
          text: 'Joined the family real estate business full time after graduation. Later projects included the redevelopment of the Commodore Hotel with Hyatt and development of Trump Tower on Fifth Avenue.',
        },
      ],
      education: [
        {
          institution: 'Wharton School, University of Pennsylvania',
          detail: "Bachelor's degree in economics, 1968.",
        },
        {
          institution: 'Fordham University',
          detail: 'Undergraduate study before transferring to the University of Pennsylvania.',
        },
      ],
      achievements: [
        {
          date: '1987',
          title: 'Publishing',
          text: 'The Art of the Deal was published, presenting accounts of business deals and negotiation.',
        },
        {
          date: '2017',
          title: 'Legislation',
          text: 'Signed the Tax Cuts and Jobs Act into law on December 22.',
        },
        {
          date: '2017–2021',
          title: 'Supreme Court nominations',
          text: 'Nominated three justices who were confirmed during the first term.',
        },
        {
          date: '2025',
          title: 'Second inauguration',
          text: 'Began a second, nonconsecutive presidential term.',
        },
      ],
    },
    sources: [
      {
        label: 'Donald J. Trump Presidential Library',
        url: 'https://www.trumplibrary.gov/trumps/president-donald-j-trump',
      },
      {
        label: 'University of Virginia Miller Center biography',
        url: 'https://millercenter.org/president/trump/life-presidency',
      },
      { label: 'IRS historical timeline, p. 45', url: 'https://www.irs.gov/pub/newsroom/irs-history-timeline_march-2019.pdf#page=45' },
    ],
    portrait: {
      src: '/assets/portraits/donald-trump.jpg',
      credit: 'Gage Skidmore',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Donald_Trump_in_July_2024_(cropped).jpg',
      license: 'CC BY-SA 2.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
      cropNote: 'Resized for web display; no cropping.',
    },
  },
  {
    id: 'obama',
    persons: 'Barack Obama',
    layout: 'classic',
    resume: {
      name: 'Barack Obama',
      headline: 'Public Service and Law',
      summary:
        "Public servant, attorney, and former law lecturer. Served two presidential terms after representing Illinois in the U.S. Senate and the Illinois State Senate. Earlier work centered on voting rights, constitutional law, and community organizing in Chicago.",
      experience: [
        {
          org: 'United States',
          role: '44th President',
          meta: '2009–2017',
          text: 'Served two terms. The first term included federal economic recovery legislation and an overhaul of health insurance law.',
        },
        {
          org: 'U.S. Senate',
          role: 'Senator for Illinois',
          meta: '2005–2008',
          text: 'Represented Illinois in the U.S. Senate before resigning following the 2008 presidential election.',
        },
        {
          org: 'Illinois State Senate',
          role: 'State Senator',
          meta: '1997–2004',
          text: "Represented the state's 13th district and served on committees covering public health, welfare, and administrative rules.",
        },
        {
          org: 'University of Chicago',
          role: 'Senior Lecturer',
          meta: '1996–2004',
          text: 'Taught law courses while also working in public service.',
        },
        {
          org: 'Developing Communities Project',
          role: 'Organizer and later Director',
          meta: '',
          text: "Worked with civic and neighborhood organizations on Chicago's South Side before attending law school.",
        },
      ],
      education: [
        { institution: 'Harvard Law School', detail: 'J.D., 1991; served as president of the Harvard Law Review.' },
        { institution: 'Columbia University', detail: 'B.A., Political Science, 1983.' },
      ],
      achievements: [
        { date: '2009', title: 'Economic recovery', text: 'Signed the American Recovery and Reinvestment Act.' },
        {
          date: '2009',
          title: 'Nobel Peace Prize',
          text: 'Received the prize for efforts in international diplomacy and cooperation.',
        },
        { date: '2010', title: 'Health policy', text: 'Signed the Affordable Care Act into law.' },
      ],
    },
    sources: [
      {
        label: 'Barack Obama Presidential Library',
        url: 'https://www.obamalibrary.gov/obamas/president-barack-obama',
      },
      {
        label: 'U.S. Congressional Biographical Directory',
        url: 'https://history.house.gov/People/Listing/O/OBAMA%2C-Barack-%28O000167%29/',
      },
      { label: 'Nobel Prize facts', url: 'https://www.nobelprize.org/prizes/peace/2009/obama/facts/' },
    ],
    portrait: {
      src: '/assets/portraits/barack-obama.jpg',
      credit: 'Gage Skidmore',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Barack_Obama_by_Gage_Skidmore.jpg',
      license: 'CC BY-SA 3.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
      cropNote: 'Cropped around the face and shoulders above the lectern and resized for web display.',
    },
  },
  {
    id: 'fei-fei-li',
    persons: 'Fei-Fei Li',
    layout: 'editorial',
    resume: {
      name: 'Fei-Fei Li',
      headline: 'AI Research and Academia',
      summary:
        'Computer scientist working in computer vision, machine learning, and human-centered AI. Career highlights span benchmark development for visual recognition, academic research leadership, industry AI, and widening access to AI education.',
      experience: [
        {
          org: 'Stanford University',
          role: 'Sequoia Professor of Computer Science',
          meta: '',
          text: 'Leads research spanning computer and robotic learning, spatial intelligence, and ambient intelligence for healthcare. Directed the Stanford Artificial Intelligence Laboratory from 2013 to 2018.',
        },
        {
          org: 'Stanford Institute for Human-Centered AI',
          role: 'Founding Co-Director',
          meta: '2019',
          text: 'Co-founded an interdisciplinary institute that brings technical research into conversation with the social sciences and humanities.',
        },
        {
          org: 'Google Cloud',
          role: 'Vice President at Google and Chief Scientist of AI/ML',
          meta: '2017–2018',
          text: 'Held research and leadership roles focused on artificial intelligence and machine learning in a cloud computing organization.',
        },
        {
          org: 'World Labs',
          role: 'Co-founder and Chief Executive Officer',
          meta: '',
          text: 'Co-founded an AI company focused on spatial intelligence and generative models.',
        },
      ],
      education: [
        { institution: 'California Institute of Technology', detail: 'Ph.D., Electrical Engineering, 2005.' },
        { institution: 'Princeton University', detail: 'B.A., Physics, 1999.' },
      ],
      achievements: [
        {
          date: '2009',
          title: 'ImageNet',
          text: 'Launched a large labeled image dataset; ImageNet and its associated challenge provided benchmarks for visual recognition research.',
        },
        {
          date: 'AI education',
          title: 'AI4ALL',
          text: 'Co-founded an educational nonprofit working to widen participation in AI.',
        },
        {
          date: '2025',
          title: 'Engineering recognition',
          text: 'Named a laureate of the Queen Elizabeth Prize for Engineering.',
        },
      ],
    },
    sources: [
      { label: 'Stanford Computer Science', url: 'https://www.cs.stanford.edu/people/fei-fei-li' },
      { label: 'Caltech Alumni', url: 'https://www.alumni.caltech.edu/fei-fei-li/' },
      { label: 'AI4ALL', url: 'https://ai-4-all.org/our-people/fei-fei-li/' },
      {
        label: 'Stanford HAI award announcement',
        url: 'https://hai.stanford.edu/news/fei-fei-li-wins-queen-elizabeth-prize-for-engineering',
      },
    ],
    portrait: {
      src: '/assets/portraits/fei-fei-li.jpg',
      credit: 'ITU Pictures',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:Fei-Fei_Li_at_AI_for_Good_2017.jpg',
      license: 'CC BY 2.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
      cropNote: 'Resized for web display; no cropping.',
    },
  },
  {
    id: 'nadella',
    persons: 'Satya Nadella',
    layout: 'modern',
    resume: {
      name: 'Satya Nadella',
      headline: 'Enterprise and Cloud Leadership',
      summary:
        'Enterprise technology executive with a background in engineering, computer science, and business administration. Progressed through research, business products, and cloud infrastructure roles at Microsoft before becoming chief executive and later board chair.',
      experience: [
        {
          org: 'Microsoft',
          role: 'Chief Executive Officer',
          meta: 'appointed February 2014; Board Chair, from 2021',
          text: 'Chosen as CEO after leading enterprise and consumer teams. Added the chair role while continuing as CEO.',
        },
        {
          org: 'Microsoft',
          role: 'Executive Vice President, Cloud and Enterprise',
          meta: '',
          text: "Led the group's shift toward cloud infrastructure and services before becoming CEO.",
        },
        {
          org: 'Microsoft',
          role: 'Earlier leadership roles, after joining in 1992',
          meta: '',
          text: 'Led research and development for the Online Services Division and served as a vice president in the Microsoft Business Division.',
        },
        {
          org: 'Sun Microsystems',
          role: 'Technology staff',
          meta: 'before 1992',
          text: 'Worked on the technology staff before joining Microsoft.',
        },
      ],
      education: [
        { institution: 'University of Chicago', detail: 'MBA.' },
        { institution: 'University of Wisconsin–Milwaukee', detail: "Master's degree, Computer Science." },
        { institution: 'Mangalore University', detail: "Bachelor's degree, Electrical Engineering." },
      ],
      achievements: [
        {
          date: 'Executive leadership',
          title: 'Cloud infrastructure',
          text: "Led Microsoft's Cloud and Enterprise group through a shift toward providing cloud services before moving into the CEO role.",
        },
        {
          date: '2016',
          title: 'LinkedIn acquisition',
          text: "Microsoft completed the acquisition of the professional networking platform during Nadella's CEO tenure.",
        },
        {
          date: '2018',
          title: 'GitHub acquisition',
          text: 'Microsoft completed the acquisition of the software development platform.',
        },
      ],
    },
    sources: [
      { label: 'Microsoft executive biography', url: 'https://news.microsoft.com/source/exec/satya-nadella/' },
      { label: 'CEO appointment', url: 'https://news.microsoft.com/source/2014/02/04/microsoft-board-names-satya-nadella-as-ceo' },
      {
        label: 'Microsoft annual filing',
        url: 'https://microsoft.gcs-web.com/static-files/1c864583-06f7-40cc-a94d-d11400c83cc8#page=18',
      },
      {
        label: 'LinkedIn acquisition',
        url: 'https://blogs.microsoft.com/blog/2016/12/08/microsoft-and-linkedin-begin-journey-to-empower-professionals-around-the-world-to-achieve-more/',
      },
      { label: 'GitHub acquisition', url: 'https://blogs.microsoft.com/blog/2018/10/26/microsoft-completes-github-acquisition/' },
    ],
    portrait: {
      src: '/assets/portraits/satya-nadella.jpg',
      credit: 'Brian Smale and Microsoft',
      sourceLabel: 'Commons file page',
      sourceUrl: 'https://commons.wikimedia.org/wiki/File:MS-Exec-Nadella-Satya-2017-08-31-22_(cropped).jpg',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      cropNote: 'Resized for web display; no cropping.',
    },
  },
];

export const EXAMPLE_NOTES = `Alex Rivera — junior product designer, based in Austin.
Did a UX design internship at Loom Labs (summer 2025): redesigned the onboarding flow, ran 6 user interviews, made Figma prototypes, shipped a simpler signup.
Freelance for two local bakeries: menus, logos, and a small ordering page.
BFA in Graphic Design from State University, graduated 2025. Coursework in interaction design and typography.
Skills: Figma, prototyping, user research, basic HTML/CSS.
Led a 4-person volunteer team building a community garden website.`;
