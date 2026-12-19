import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { submitContactMessage } from '../lib/firestoreData';
import { ASSETS } from '../lib/compatibility';
import type { PageRoute } from '../types';
import { useToast } from '../components/ToastContext';

export function AboutPage({ onNavigate }: { onNavigate: (p: PageRoute) => void }) {
  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-16 text-[#FFF8F4]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
            About DonorLoop
          </p>
          <h1 className="mt-2 max-w-3xl font-[Outfit] text-3xl font-extrabold tracking-tight text-[#FFF8F4] sm:text-5xl">
            Replacing fragmented chat forwards with calm coordination.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#D8C7F2]/85">
            When someone needs blood, families often share unverified messages across chat apps.
            DonorLoop gives communities one trusted, privacy-first platform from initial listing
            to blood bank confirmation.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-[2rem] border border-[#E9DCE3] bg-white shadow-[0_24px_60px_-24px_rgba(49,8,23,0.3)]">
          <img
            src={ASSETS.editorialPavilion}
            alt="DonorLoop modern medical coordination pavilion at dusk"
            referrerPolicy="no-referrer"
            className="aspect-[16/9] w-full object-cover"
          />
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              icon: Users,
              title: 'Built for communities',
              desc: 'Campus drives, neighborhood networks, and families share one structured directory instead of reposting old messages.',
              tone: 'bg-white',
            },
            {
              icon: ShieldCheck,
              title: 'Privacy by default',
              desc: 'Donor phone numbers, email addresses, and street locations remain shielded and unlock only after explicit acceptance.',
              tone: 'bg-[#D8C7F2]/35 border-[#C9B4EA]/60',
            },
            {
              icon: ClipboardCheck,
              title: 'Clear medical boundary',
              desc: 'DonorLoop coordinates communication only. Eligibility checks, blood grouping, and transfusions stay with licensed blood banks.',
              tone: 'bg-[#F8E8DC]/75',
            },
          ].map((item) => (
            <div
              key={item.title}
              className={`rounded-3xl border border-[#E9DCE3] p-7 ${item.tone}`}
            >
              <item.icon className="h-6 w-6 text-[#D7193F]" />
              <h2 className="mt-4 font-[Outfit] text-xl font-bold text-[#17131D]">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4B4453]">{item.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('donor-register')}
            className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
          >
            Become a Donor
          </button>
          <button
            type="button"
            onClick={() => onNavigate('request-blood')}
            className="cursor-pointer rounded-2xl border border-[#310817]/25 bg-white px-6 py-3.5 text-sm font-bold text-[#310817] hover:bg-[#310817] hover:text-white"
          >
            Create Blood Request
          </button>
        </div>
      </div>
    </div>
  );
}

export function HowItWorksPage({ onNavigate }: { onNavigate: (p: PageRoute) => void }) {
  const steps = [
    {
      num: '01',
      title: 'Register an account & donor profile',
      desc: 'Users register as a Donor or Requester. Donors complete a detailed profile with age (18–65), blood group, district, preferred contact method, and availability toggle. A unique DNR ID is generated automatically.',
    },
    {
      num: '02',
      title: 'Raise a structured blood request',
      desc: 'Requesters enter patient reference name, blood group, units required, hospital location, required date, urgency level, and contact details. Duplicate detection prevents accidentally filing identical active requests.',
    },
    {
      num: '03',
      title: 'Discover & invite potentially compatible donors',
      desc: 'DonorLoop highlights exact and potentially compatible available donors sorted by city match. Direct contact information remains masked until a donor responds.',
    },
    {
      num: '04',
      title: 'Accept, decline & coordinate with the blood bank',
      desc: 'Donors accept or decline requests with an optional time-window note. When accepted, status updates from Pending to Matched and contact details unlock strictly between the requester and accepted donor.',
    },
    {
      num: '05',
      title: 'Track progress until closure',
      desc: 'Requesters and administrators update request status across Matched, In Progress, Fulfilled, Closed, or Cancelled—maintaining a clean centralized coordination history.',
    },
  ];

  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-14 text-[#FFF8F4]">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
            Workflow Guide
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-5xl">
            How DonorLoop coordinates every request
          </h1>
          <p className="mt-3 max-w-2xl text-base text-[#D8C7F2]/80">
            Five structured stages bring clarity for families, donors, and coordinators.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="divide-y divide-[#F0E5EB] rounded-3xl border border-[#E9DCE3] bg-white shadow-sm">
          {steps.map((s) => (
            <div key={s.num} className="grid grid-cols-1 gap-3 p-7 sm:grid-cols-12 sm:items-start">
              <span className="font-mono text-sm font-bold text-[#D7193F] sm:col-span-2">
                {s.num}.
              </span>
              <div className="sm:col-span-10">
                <h2 className="font-[Outfit] text-xl font-bold text-[#17131D]">{s.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#5C5364]">{s.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-5 text-sm text-[#92400E]">
          <strong>Healthcare Coordination Boundary:</strong> DonorLoop does not screen medical
          eligibility, verify laboratory blood typing, store blood units, or issue clinical advice.
          Always coordinate final screening directly at the hospital or licensed blood bank.
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('find-donors')}
            className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white"
          >
            Explore Donors
          </button>
          <button
            type="button"
            onClick={() => onNavigate('blood-requests')}
            className="cursor-pointer rounded-2xl border border-[#310817]/25 bg-white px-6 py-3.5 text-sm font-bold text-[#310817] hover:bg-[#310817] hover:text-white"
          >
            View Blood Requests
          </button>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await submitContactMessage({ name, email, subject, message });
      setSubmittedId(res.id);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      showToast('success', 'Inquiry submitted', `Reference ID: ${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-14 text-[#FFF8F4]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
            Contact Desk
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-5xl">
            Reach DonorLoop
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#D8C7F2]/80 sm:text-base">
            Questions about organizing a campus blood awareness drive, donor profile updates, or
            platform coordination? Send a message directly to the administrator desk.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-3xl border border-[#E9DCE3] bg-[#F8E8DC]/65 p-7 space-y-5 text-sm text-[#3E3548]">
              <p className="flex items-start gap-3">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#D7193F]" />
                <span>coordination@donorloop.example</span>
              </p>
              <p className="flex items-start gap-3">
                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-[#D7193F]" />
                <span className="tabular-nums">+91 40 0000 0000 (Demonstration Desk)</span>
              </p>
              <p className="flex items-start gap-3">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#D7193F]" />
                <span>SHORe 5th Edition Innovation Hub, India</span>
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9DCE3] bg-white p-7 shadow-sm sm:p-9 lg:col-span-7">
            {submittedId ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-[#16A34A]" />
                <h2 className="mt-4 font-[Outfit] text-2xl font-bold text-[#17131D]">
                  Message received
                </h2>
                <p className="mt-1 text-sm text-[#6A5F72]">
                  Logged in the coordinator inbox with reference{' '}
                  <span className="font-mono font-semibold text-[#17131D]">{submittedId}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => setSubmittedId(null)}
                  className="mt-6 cursor-pointer rounded-xl border border-[#E9DCE3] px-5 py-2.5 text-sm font-semibold text-[#17131D] hover:bg-[#FFF8F4]"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {error && (
                  <div className="rounded-xl border border-[#FDA4AF] bg-[#FFF1F2] p-3 text-sm text-[#9F1239]">
                    {error}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="contact-name" className="block text-xs font-semibold text-[#3E3548]">
                      Full Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block text-xs font-semibold text-[#3E3548]">
                      Email Address
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="contact-subject" className="block text-xs font-semibold text-[#3E3548]">
                    Subject
                  </label>
                  <input
                    id="contact-subject"
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-message" className="block text-xs font-semibold text-[#3E3548]">
                    Message
                  </label>
                  <textarea
                    id="contact-message"
                    rows={4}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3.5 py-2.5 text-sm focus:border-[#D7193F] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {submitting ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' | 'disclaimer' }) {
  const content =
    kind === 'privacy'
      ? {
          title: 'Privacy Policy',
          sections: [
            ['Contact Data Protection', 'Public donor listings never expose full surnames, street addresses, email addresses, or mobile numbers. Only district, city, blood group, and availability status appear in discovery results.'],
            ['Consent-Based Reveal', 'Direct contact details are revealed exclusively to the requester after a registered donor explicitly submits an Accepted response to that specific request, or to authorized platform administrators.'],
            ['Account Security', 'Sign-in is handled through Firebase Authentication with Google, and private user, donor, and request contact details are isolated in protected Cloud Firestore collections accessible only to owners, authorized admins, or consented participants.'],
            ['Demonstration Data Notice', 'All seeded donor names, requests, and contact numbers in this demonstration build are fictional sample entries created strictly for SHORe 5th Edition evaluation.'],
          ],
        }
      : kind === 'terms'
        ? {
            title: 'Terms & Conditions',
            sections: [
              ['Permitted Use', 'DonorLoop may be used strictly for voluntary blood donation coordination, community awareness, and organized request tracking. Commercial solicitation or charging fees for blood is strictly prohibited.'],
              ['Account Responsibilities', 'Users agree to submit accurate request information, avoid duplicate postings, and update their donor availability promptly whenever unavailable.'],
              ['Access & Moderation', 'Administrators may flag or unverify profiles and close stale or duplicate requests to keep the coordination directory trustworthy.'],
            ],
          }
        : {
            title: 'Medical Coordination Disclaimer',
            sections: [
              ['Not a Medical Service', 'DonorLoop is a digital coordination platform only. It is not a hospital, blood bank, diagnostic laboratory, or medical advisory service.'],
              ['Professional Confirmation Required', 'Blood group compatibility hints shown during discovery are provided strictly for initial awareness. Final blood typing, cross-matching, infectious disease screening, and donor eligibility approval must always be carried out by qualified healthcare professionals and licensed blood banks.'],
              ['Emergency Care', 'In a life-threatening medical emergency, contact local emergency medical services and the hospital blood bank immediately rather than waiting for online responses.'],
            ],
          };

  return (
    <div className="bg-[#FFF8F4]">
      <div className="dl-dark-band -mt-20 pt-28 pb-12 text-[#FFF8F4]">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
            DonorLoop Policies
          </p>
          <h1 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
            {content.title}
          </h1>
        </div>
      </div>
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="space-y-7 rounded-3xl border border-[#E9DCE3] bg-white p-8 shadow-sm">
          {content.sections.map(([heading, body]) => (
            <section key={heading}>
              <h2 className="font-[Outfit] text-lg font-bold text-[#17131D]">{heading}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4B4453]">{body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
