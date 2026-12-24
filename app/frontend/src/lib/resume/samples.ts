import { SampleCardData } from './types';

export const SAMPLE_DISCLAIMER = 'Public biography sample · Unofficial and not endorsed';

export const SAMPLE_CARDS: SampleCardData[] = [
  {
    id: 'musk',
    persons: 'Elon Musk',
    role: 'Technology Founder',
    layout: 'modern',
    focus: 'Electric vehicles, space technology, and company leadership.',
    resume: {
      name: 'Elon Musk',
      headline: 'Technology Founder',
      summary: 'Focus: Electric vehicles, space technology, and company leadership.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: 'Chief Executive Officer',
              subtitle: 'Tesla',
              meta: 'Appointed October 2008',
              bullets: [
                'Joined the board in 2004 and later took on the CEO role.',
                'Tesla develops electric vehicles and energy storage products.',
              ],
            },
            {
              title: 'Founder',
              subtitle: 'SpaceX',
              meta: '2002',
              bullets: [
                'Founded the space transportation company and took on its chief executive and chief technology roles.',
              ],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            {
              title: 'B.A., Physics; B.S., Business (Wharton)',
              subtitle: 'University of Pennsylvania',
              meta: '',
              bullets: [],
            },
          ],
        },
      ],
    },
    sources: [
      {
        label: "Tesla's annual report filing",
        url: 'https://www.sec.gov/Archives/edgar/data/1318605/000110465926053166/tm2611837d1_10ka.htm',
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
    role: 'Product Founder',
    layout: 'editorial',
    focus: 'Consumer technology, product strategy, and company leadership.',
    resume: {
      name: 'Mark Zuckerberg',
      headline: 'Product Founder',
      summary: 'Focus: Consumer technology, product strategy, and company leadership.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: 'Co-founder and Chief Executive Officer',
              subtitle: 'Facebook / Meta',
              meta: 'Since 2004',
              bullets: [
                "Co-founded Facebook in 2004 and sets Meta's product strategy and direction.",
              ],
            },
            {
              title: 'Chair of the Board',
              subtitle: 'Meta',
              meta: 'Since 2012',
              bullets: ['Added the board chair role alongside the chief executive role.'],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            {
              title: 'Studied computer science',
              subtitle: 'Harvard University',
              meta: '',
              bullets: [
                'Studied computer science at Harvard University before relocating to California. No degree is listed.',
              ],
            },
          ],
        },
      ],
    },
    sources: [
      { label: 'Meta leadership biography', url: 'https://www.meta.com/about/leadership/mark-zuckerberg/' },
      {
        label: 'Meta proxy statement',
        url: 'https://www.sec.gov/Archives/edgar/data/1326801/000162828026025532/meta-20260416.htm',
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
    role: 'Public Office and Business',
    layout: 'classic',
    focus: 'Federal executive office, real estate development, and television production.',
    resume: {
      name: 'Donald J. Trump',
      headline: 'Public Office and Business',
      summary: 'Focus: Federal executive office, real estate development, and television production.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: '47th President',
              subtitle: 'United States',
              meta: 'Second term began January 2025',
              bullets: ['Returned to the presidency following the 2024 election.'],
            },
            {
              title: '45th President',
              subtitle: 'United States',
              meta: '2017–2021',
              bullets: [
                'Served the first of two nonconsecutive terms and nominated three U.S. Supreme Court justices during that term.',
              ],
            },
            {
              title: 'Host and Producer',
              subtitle: 'The Apprentice',
              meta: '2004–2015',
              bullets: [
                'Hosted and produced the television program after establishing a career in real estate development.',
              ],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            {
              title: 'Wharton School graduate',
              subtitle: 'University of Pennsylvania',
              meta: '',
              bullets: [],
            },
          ],
        },
      ],
    },
    sources: [
      {
        label: 'Donald J. Trump Presidential Library',
        url: 'https://www.trumplibrary.gov/trumps/president-donald-j-trump',
      },
      {
        label: 'White House biography',
        url: 'https://www.whitehouse.gov/administration/donald-j-trump/',
      },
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
    role: 'Public Service and Law',
    layout: 'classic',
    focus: 'Public administration, legislation, constitutional law, and community organizing.',
    resume: {
      name: 'Barack Obama',
      headline: 'Public Service and Law',
      summary:
        'Focus: Public administration, legislation, constitutional law, and community organizing.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: '44th President',
              subtitle: 'United States',
              meta: '2009–2017',
              bullets: [
                'Served two terms.',
                'Signed the American Recovery and Reinvestment Act in 2009 and the Affordable Care Act in 2010.',
              ],
            },
            {
              title: 'Senator for Illinois',
              subtitle: 'U.S. Senate',
              meta: '2005–2008',
              bullets: ['Represented Illinois before taking office as president.'],
            },
            {
              title: 'Community Organizer and later Director',
              subtitle: 'Developing Communities Project',
              meta: '',
              bullets: ["Worked with neighborhood and civic organizations on Chicago's South Side."],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            {
              title: 'J.D., 1991',
              subtitle: 'Harvard Law School',
              meta: '',
              bullets: ['President of the Harvard Law Review.'],
            },
            {
              title: 'B.A., Political Science, 1983',
              subtitle: 'Columbia University',
              meta: '',
              bullets: [],
            },
          ],
        },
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
    role: 'AI Research and Academia',
    layout: 'editorial',
    focus: 'Computer vision, machine learning, and AI research leadership.',
    resume: {
      name: 'Fei-Fei Li',
      headline: 'AI Research and Academia',
      summary: 'Focus: Computer vision, machine learning, and AI research leadership.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: 'Sequoia Professor of Computer Science and Founding Co-Director, Stanford HAI',
              subtitle: 'Stanford University',
              meta: '',
              bullets: ['Directed the Stanford Artificial Intelligence Laboratory from 2013 to 2018.'],
            },
            {
              title: 'ImageNet and the ImageNet Challenge',
              subtitle: '',
              meta: '',
              bullets: ['Created a large-scale image dataset and a benchmark for evaluating computer vision systems.'],
            },
            {
              title: 'Chief Scientist of AI/ML',
              subtitle: 'Google Cloud',
              meta: '2017–2018',
              bullets: ['Held the chief scientist role while serving as a vice president at Google.'],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            {
              title: 'Ph.D., Electrical Engineering, 2005',
              subtitle: 'California Institute of Technology',
              meta: '',
              bullets: [],
            },
            {
              title: 'B.A., Physics, 1999',
              subtitle: 'Princeton University',
              meta: '',
              bullets: [],
            },
          ],
        },
      ],
    },
    sources: [
      { label: 'Stanford Computer Science biography', url: 'https://www.cs.stanford.edu/people/fei-fei-li' },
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
    role: 'Enterprise and Cloud Leadership',
    layout: 'modern',
    focus: 'Cloud infrastructure, enterprise technology, and corporate leadership.',
    resume: {
      name: 'Satya Nadella',
      headline: 'Enterprise and Cloud Leadership',
      summary: 'Focus: Cloud infrastructure, enterprise technology, and corporate leadership.',
      sections: [
        {
          title: 'Experience',
          kind: 'entries',
          items: [
            {
              title: 'Chief Executive Officer and Chair',
              subtitle: 'Microsoft',
              meta: 'Appointed February 2014',
              bullets: [
                'Joined Microsoft in 1992 and held enterprise and consumer leadership roles before becoming CEO.',
              ],
            },
            {
              title: 'Executive Vice President, Cloud and Enterprise',
              subtitle: 'Microsoft',
              meta: '',
              bullets: [
                "Led Microsoft's transition toward cloud infrastructure and services before becoming CEO.",
                'Earlier roles included leading R&D for the Online Services Division.',
              ],
            },
          ],
        },
        {
          title: 'Education',
          kind: 'entries',
          items: [
            { title: 'MBA', subtitle: 'University of Chicago', meta: '', bullets: [] },
            { title: 'M.S., Computer Science', subtitle: 'University of Wisconsin–Milwaukee', meta: '', bullets: [] },
            {
              title: "Bachelor's degree, Electrical Engineering",
              subtitle: 'Mangalore University',
              meta: '',
              bullets: [],
            },
          ],
        },
      ],
    },
    sources: [
      { label: 'Microsoft executive biography', url: 'https://news.microsoft.com/source/exec/satya-nadella/' },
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
