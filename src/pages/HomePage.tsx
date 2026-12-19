import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  CheckCircle2,
  ClipboardList,
  Lock,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ASSETS, BLOOD_GROUPS, COMPATIBLE_DONORS_INFO } from '../lib/compatibility';
import type {
  BloodGroup,
  BloodRequestItem,
  ChatParticipantMeta,
  PageRoute,
  PlatformStats,
  PublicDonor,
} from '../types';
import { AnimatedCounter } from '../components/AnimatedCounter';
import { HeroBloodDrop3D } from '../components/three/HeroBloodDrop3D';
import { BloodVault3D } from '../components/three/BloodVault3D';

interface HomePageProps {
  stats: PlatformStats | null;
  donors: PublicDonor[];
  requests: BloodRequestItem[];
  onNavigate: (page: PageRoute, opts?: { bloodGroup?: BloodGroup }) => void;
  onOpenMap: (bloodGroup: BloodGroup | 'ALL') => void;
  onOpenChat: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

const TESTIMONIALS = [
  {
    name: 'Priya Sharma',
    role: 'Registered O+ Donor · Hyderabad',
    quote:
      'Instead of seeing the same forwarded message in five chat groups, I received one structured request with hospital desk details and confirmed my visit in under a minute.',
    avatar: ASSETS.avatarPriya,
  },
  {
    name: 'Arjun Nair',
    role: 'Community Volunteer · Hyderabad',
    quote:
      'Keeping contact numbers private until a donor explicitly accepts made our student volunteers far more comfortable joining the coordination directory.',
    avatar: ASSETS.avatarArjun,
  },
  {
    name: 'Kavita Deshpande',
    role: 'Blood Drive Coordinator · Pune',
    quote:
      'Tracking Accepted, Declined, and Pending responses in one calm view saves families hours of stressful calls while clinical teams handle screening.',
    avatar: ASSETS.avatarKavita,
  },
];

export function HomePage({
  stats,
  donors,
  requests,
  onNavigate,
  onOpenMap,
  onOpenChat,
}: HomePageProps) {
  const [pavilionImgError, setPavilionImgError] = useState(false);
  const [vaultGroup, setVaultGroup] = useState<BloodGroup | 'ALL'>('A+');

  const countByGroup = (bg: BloodGroup) =>
    stats?.bloodGroupCounts.find((x) => x.bloodGroup === bg);

  const inspectGroupIn3D = (bg: BloodGroup) => {
    setVaultGroup(bg);
    document.getElementById('blood-vault-3d')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="bg-[#FFF8F4] text-[#17131D]">
      {/* ========================================================
          1. CINEMATIC HERO — DEEP BURGUNDY TO MIDNIGHT PLUM
         ======================================================== */}
      <section className="dl-hero-canvas relative overflow-hidden pt-28 pb-16 sm:pt-32 sm:pb-24">
        {/* Atmospheric architectural grid + ambient radial orbs */}
        <div className="dl-subtle-grid pointer-events-none absolute inset-0 opacity-70" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-[#FF4D6D]/16 blur-[110px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 bottom-0 h-80 w-80 rounded-full bg-[#D8C7F2]/14 blur-[110px]"
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:gap-8 lg:px-8">
          {/* Left: Massive editorial headline + glowing CTAs */}
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#FF8298] uppercase">
              Every Drop Connects Lives
            </p>

            <h1
              className="mt-5 font-[Outfit] font-extrabold tracking-[-0.035em] text-[#FFF8F4]"
              style={{
                fontSize: 'clamp(2.55rem, 5.1vw, 4.45rem)',
                lineHeight: 1.03,
              }}
            >
              <span className="block">BE THE REASON</span>
              <span className="block">SOMEONE GETS</span>
              <span className="dl-text-gradient block">ANOTHER TOMORROW.</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-[#D8C7F2]/85 sm:text-lg">
              One connection can change everything. Discover a smarter way to connect blood donors
              with people who need them.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onNavigate('donor-register')}
                className="dl-btn-primary group inline-flex cursor-pointer items-center gap-2.5 rounded-2xl px-7 py-4 text-sm font-bold tracking-wide text-white transition-all duration-200 hover:-translate-y-0.5"
              >
                BECOME A DONOR
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('request-blood')}
                className="group inline-flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[#F8E8DC]/24 bg-white/8 px-7 py-4 text-sm font-bold tracking-wide text-[#FFF8F4] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#FF8298]/70 hover:bg-white/14"
              >
                REQUEST BLOOD
                <ArrowUpRight className="h-4 w-4 text-[#FF8298] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </div>

            {/* Quiet unboxed trust signals + 3D jump link */}
            <div className="mt-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[#F8E8DC]/12 pt-5 text-xs text-[#F8E8DC]/75">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span>Privacy-masked donor directory</span>
                <span aria-hidden="true" className="text-[#FF8298]">·</span>
                <span>Unique REQ &amp; DNR tracking IDs</span>
                <span aria-hidden="true" className="text-[#FF8298]">·</span>
                <span>Hospital blood bank verified screening</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('blood-vault-3d')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-[#FF8298] transition-colors hover:text-[#FFF8F4]"
              >
                <Box className="h-3.5 w-3.5" />
                Explore 3D Blood Bank
              </button>
            </div>
          </div>

          {/* Right: Live Interactive 3D Sculpted Ruby Blood Drop */}
          <div className="relative flex items-center justify-center lg:col-span-6">
            {/* Soft aura behind 3D canvas */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-6 rounded-full bg-gradient-to-tr from-[#D7193F]/30 via-[#FF4D6D]/18 to-[#D8C7F2]/20 blur-[60px]"
            />

            <div className="relative w-full max-w-[560px]">
              {/* Main interactive 3D sculpted ruby blood drop stage */}
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[2rem] border border-[#F8E8DC]/18 bg-[radial-gradient(circle_at_50%_40%,#3e0c21_0%,#1c0a24_62%,#120618_100%)] shadow-[0_32px_80px_-20px_rgba(0,0,0,0.75)]">
                <HeroBloodDrop3D fallbackImageSrc={ASSETS.heroDrop3d} />
                <div className="pointer-events-none absolute right-4 bottom-3 text-[10px] font-medium tracking-wider text-[#F8E8DC]/50 uppercase">
                  Drag to rotate 3D
                </div>
              </div>

              {/* Floating Card 1 — solid translucent dark plum (no backdrop-filter over WebGL) */}
              <div
                className="dl-animate-float absolute -bottom-5 left-3 hidden rounded-2xl border border-[#F8E8DC]/18 px-4 py-3 shadow-2xl sm:block sm:-left-6"
                style={{ backgroundColor: 'rgba(25, 13, 39, 0.94)' }}
              >
                <p className="text-[11px] font-medium text-[#D8C7F2]/80">Available Donors</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-[Outfit] text-2xl font-bold text-[#FFF8F4] tabular-nums">
                    <AnimatedCounter value={stats?.availableDonors ?? 0} />
                  </span>
                  <span className="text-xs font-medium text-[#FF8298]">
                    of {stats?.registeredDonors ?? 0}
                  </span>
                </div>
              </div>

              {/* Floating Card 2 — solid translucent dark plum (no backdrop-filter over WebGL) */}
              <div
                className="dl-animate-float-delayed absolute -top-5 right-3 hidden rounded-2xl border border-[#F8E8DC]/18 px-4 py-3 shadow-2xl sm:block sm:-right-5"
                style={{ backgroundColor: 'rgba(25, 13, 39, 0.94)' }}
              >
                <p className="text-[11px] font-medium text-[#D8C7F2]/80">Open Coordination</p>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-[Outfit] text-2xl font-bold text-[#F8E8DC] tabular-nums">
                    <AnimatedCounter value={stats?.activeRequests ?? 0} />
                  </span>
                  <span className="text-xs font-medium text-[#D8C7F2]/80">active requests</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Impact Metrics Band inside bottom of hero */}
        <div className="relative mx-auto mt-16 max-w-7xl px-4 sm:px-6 lg:mt-20 lg:px-8">
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-[#F8E8DC]/14 bg-[#F8E8DC]/12 backdrop-blur-md lg:grid-cols-4">
            {[
              {
                label: 'Registered Donors',
                value: stats?.registeredDonors ?? 0,
                sub: `${stats?.availableDonors ?? 0} ready to coordinate`,
              },
              {
                label: 'Blood Requests',
                value: stats?.bloodRequests ?? 0,
                sub: 'Tracked with unique REQ IDs',
              },
              {
                label: 'Successful Connections',
                value: stats?.successfulConnections ?? 0,
                sub: 'Accepted or fulfilled',
              },
              {
                label: 'Active Requests',
                value: stats?.activeRequests ?? 0,
                sub: 'Pending, matched, in progress',
              },
            ].map((metric) => (
              <div key={metric.label} className="bg-[#190D27]/78 p-6 sm:p-7">
                <p className="text-xs font-medium text-[#D8C7F2]/75">{metric.label}</p>
                <p className="mt-2 font-[Outfit] text-3xl font-bold text-[#FFF8F4] sm:text-4xl">
                  <AnimatedCounter value={metric.value} />
                </p>
                <p className="mt-1.5 text-xs text-[#F8E8DC]/65">{metric.sub}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-right text-[11px] text-[#D8C7F2]/60">
            Demonstration dataset · Counts update live as you register donors or submit requests
          </p>
        </div>
      </section>

      {/* ========================================================
          1B. INTERACTIVE 3D BLOOD BANK & LIVE DONOR FLOW
         ======================================================== */}
      <section
        id="blood-vault-3d"
        className="dl-dark-band relative overflow-hidden border-y border-[#F8E8DC]/10 py-20 text-[#FFF8F4]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-[0.14em] text-[#FF8298] uppercase">
                Interactive 3D Visualization
              </p>
              <h2 className="mt-2 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4] sm:text-4xl">
                3D Blood Bank &amp; <span className="dl-text-gradient">Donor Flow Studio</span>
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#D8C7F2]/82 sm:text-base">
                Explore all eight blood sacks suspended on the coordination rack. Select any group
                such as <strong className="text-[#FFF8F4]">A+</strong> to watch donating members
                stream live flow animations straight into the sack—or switch between sample showcase
                and live Firestore data.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('donor-register')}
              className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 self-start rounded-xl px-5 py-3 text-xs font-bold tracking-wide text-white transition-all hover:-translate-y-0.5 lg:self-auto"
            >
              JOIN THE DONATION FLOW
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <BloodVault3D
            stats={stats}
            donors={donors}
            requests={requests}
            focusedGroup={vaultGroup}
            onFocusedGroupChange={setVaultGroup}
            onNavigate={onNavigate}
            onOpenMap={onOpenMap}
            onOpenChat={onOpenChat}
          />
        </div>
      </section>

      {/* ========================================================
          2. WARM IVORY — BLOOD GROUP EXPLORER
         ======================================================== */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] text-[#D7193F] uppercase">
              Discovery Directory
            </p>
            <h2 className="mt-2 font-[Outfit] text-3xl font-bold text-[#17131D] sm:text-4xl">
              Explore by Blood Group
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-[#5C5364] sm:text-base">
              Select any blood group to discover available registered donors, or jump directly into
              its interactive 3D blood sack. Final compatibility and screening are always performed
              by licensed blood banks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('find-donors')}
            className="inline-flex cursor-pointer items-center gap-1.5 self-start rounded-xl border border-[#17131D]/15 bg-white px-4 py-2.5 text-sm font-semibold text-[#17131D] transition-all hover:border-[#D7193F] hover:text-[#D7193F] sm:self-auto"
          >
            View all donors
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {BLOOD_GROUPS.map((bg) => {
            const info = COMPATIBLE_DONORS_INFO[bg];
            const counts = countByGroup(bg);
            return (
              <div
                key={bg}
                className="group relative overflow-hidden rounded-2xl border border-[#E9DCE3] bg-white p-6 text-left shadow-[0_6px_24px_-16px_rgba(49,8,23,0.18)] transition-all duration-200 hover:-translate-y-1 hover:border-[#310817] hover:bg-[#310817] hover:shadow-[0_20px_42px_-18px_rgba(49,8,23,0.55)]"
              >
                <button
                  type="button"
                  onClick={() => onNavigate('find-donors', { bloodGroup: bg })}
                  className="w-full cursor-pointer text-left"
                >
                  <div className="flex items-start justify-between">
                    <span className="font-[Outfit] text-4xl font-extrabold tracking-tight text-[#D7193F] transition-colors group-hover:text-[#FF8298]">
                      {bg}
                    </span>
                    <ArrowUpRight className="h-5 w-5 text-[#9F92A8] transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#F8E8DC]" />
                  </div>
                  <p className="mt-5 text-xs font-semibold text-[#17131D] transition-colors group-hover:text-[#FFF8F4]">
                    <span className="tabular-nums">{counts?.availableDonors ?? 0}</span> available
                    <span className="mx-1.5 opacity-40">·</span>
                    <span className="tabular-nums opacity-75">
                      {counts?.openRequests ?? 0} open req
                    </span>
                  </p>
                  <p className="mt-1.5 text-xs text-[#6A5F72] transition-colors group-hover:text-[#D8C7F2]/85">
                    Receives: <span className="font-mono">{info.receivesFrom}</span>
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => inspectGroupIn3D(bg)}
                  className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E9DCE3] bg-[#FFF8F4] px-2.5 py-1 text-[11px] font-semibold text-[#310817] transition-colors group-hover:border-[#FF8298]/40 group-hover:bg-white/10 group-hover:text-[#F8E8DC] hover:!bg-[#D7193F] hover:!text-white"
                >
                  <Box className="h-3 w-3" />
                  Inspect in 3D
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* ========================================================
          3. DEEP MIDNIGHT PLUM — HOW IT WORKS + ARCHITECTURAL PAVILION
         ======================================================== */}
      <section className="dl-dark-band relative overflow-hidden py-20 text-[#FFF8F4]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
              Seamless Coordination
            </p>
            <h2 className="mt-2 font-[Outfit] text-3xl font-bold text-[#FFF8F4] sm:text-4xl">
              From urgent need to calm, tracked response.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D8C7F2]/80 sm:text-base">
              DonorLoop replaces chaotic forwarded messages with one graceful four-step loop shared
              between donors, requesters, and hospital coordinators.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {[
                {
                  num: '01',
                  title: 'Register as a donor',
                  desc: 'Add blood group, district, availability toggle, and contact preference to receive your unique DNR ID.',
                },
                {
                  num: '02',
                  title: 'Create or discover a request',
                  desc: 'Raise structured hospital requests with urgency levels and automatic duplicate detection.',
                },
                {
                  num: '03',
                  title: 'Connect privately',
                  desc: 'Phone numbers stay shielded until a donor explicitly chooses to accept the request.',
                },
                {
                  num: '04',
                  title: 'Track to closure',
                  desc: 'Monitor Accepted and Declined responses live while clinicians complete final screening.',
                },
              ].map((step) => (
                <div
                  key={step.num}
                  className="rounded-2xl border border-[#F8E8DC]/12 bg-white/[0.04] p-5 backdrop-blur-sm transition-colors hover:border-[#FF8298]/35"
                >
                  <p className="font-mono text-xs font-semibold text-[#FF8298]">{step.num}.</p>
                  <h3 className="mt-2 font-[Outfit] text-base font-semibold text-[#FFF8F4]">
                    {step.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#D8C7F2]/75">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-[2rem] border border-[#F8E8DC]/15 bg-[#17131D]/50 shadow-[0_30px_70px_-20px_rgba(0,0,0,0.65)]">
              {!pavilionImgError ? (
                <img
                  src={ASSETS.editorialPavilion}
                  alt="Modern architectural blood coordination pavilion illuminated at twilight"
                  referrerPolicy="no-referrer"
                  onError={() => setPavilionImgError(true)}
                  className="aspect-[16/10] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[16/10] items-center justify-center bg-[#310817] p-8">
                  <ClipboardList className="h-14 w-14 text-[#FF8298]" />
                </div>
              )}
              <div className="flex items-start justify-between gap-4 border-t border-[#F8E8DC]/12 bg-[#190D27]/90 px-6 py-5">
                <div>
                  <p className="font-[Outfit] text-base font-semibold text-[#FFF8F4]">
                    Coordination, never clinical advice
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#D8C7F2]/78">
                    All donor eligibility checks, cross-matching, and transfusions remain strictly
                    with qualified healthcare professionals and licensed blood banks.
                  </p>
                </div>
                <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#F8E8DC]" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          4. CHAMPAGNE & IVORY — ASYMMETRIC BENTO FEATURES
         ======================================================== */}
      <section className="bg-gradient-to-b from-[#FFF8F4] to-[#F8E8DC]/60 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.12em] text-[#D7193F] uppercase">
              Crafted For Trust
            </p>
            <h2 className="mt-2 font-[Outfit] text-3xl font-bold text-[#17131D] sm:text-4xl">
              Why DonorLoop stands apart
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Hero dark burgundy bento tile */}
            <div className="dl-hero-canvas flex flex-col justify-between rounded-3xl border border-[#310817] p-8 text-[#FFF8F4] shadow-xl lg:col-span-2">
              <div>
                <Search className="h-6 w-6 text-[#FF8298]" />
                <h3 className="mt-5 font-[Outfit] text-2xl font-bold text-[#FFF8F4]">
                  Privacy-first donor discovery
                </h3>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D8C7F2]/85 sm:text-base">
                  Filter active donors by blood group, compatibility awareness, city, and live
                  availability. Full names, phone numbers, email addresses, and street locations
                  stay completely shielded until a donor chooses to accept a request.
                </p>
              </div>
              <div className="mt-8">
                <button
                  type="button"
                  onClick={() => onNavigate('find-donors')}
                  className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-[#F8E8DC] transition-colors hover:text-[#FF8298]"
                >
                  Open donor directory
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Soft Lavender Accent Tile */}
            <div className="rounded-3xl border border-[#C9B4EA]/60 bg-[#D8C7F2]/45 p-8">
              <ClipboardList className="h-6 w-6 text-[#310817]" />
              <h3 className="mt-5 font-[Outfit] text-xl font-bold text-[#17131D]">
                Organized requests
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#3E3548]">
                Every request receives a unique REQ identifier, urgency tier, required date, and
                automatic duplicate-submission prevention.
              </p>
            </div>

            {/* Crisp Warm White Tiles */}
            <div className="rounded-3xl border border-[#E9DCE3] bg-white p-7 shadow-sm">
              <CheckCircle2 className="h-6 w-6 text-[#16A34A]" />
              <h3 className="mt-4 font-[Outfit] text-lg font-bold text-[#17131D]">
                Live response timeline
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C5364]">
                Track Invited, Accepted, and Declined responses clearly—no more chasing outdated
                forwards across chat apps.
              </p>
            </div>

            <div className="rounded-3xl border border-[#E9DCE3] bg-white p-7 shadow-sm">
              <Lock className="h-6 w-6 text-[#D7193F]" />
              <h3 className="mt-4 font-[Outfit] text-lg font-bold text-[#17131D]">
                Role-protected dashboards
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5C5364]">
                Dedicated experiences with Firebase authentication and Firestore security rules for
                Donors, Requesters, and Administrators.
              </p>
            </div>

            <div className="rounded-3xl border border-[#E9DCE3] bg-[#F8E8DC] p-7">
              <Users className="h-6 w-6 text-[#310817]" />
              <h3 className="mt-4 font-[Outfit] text-lg font-bold text-[#17131D]">
                Donor-controlled availability
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#3E3548]">
                Pause or reactivate your availability in one click without losing your coordination
                history.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================
          5. COMMUNITY VOICES (FICTIONAL DEMO) + FINAL CTA
         ======================================================== */}
      <section className="bg-[#FFF8F4] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] text-[#D7193F] uppercase">
                Community Stories
              </p>
              <h2 className="mt-2 font-[Outfit] text-3xl font-bold text-[#17131D] sm:text-4xl">
                Designed for real human moments
              </h2>
            </div>
            <span className="text-xs font-medium text-[#6A5F72]">
              Fictional demonstration testimonials
            </span>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <figure
                key={t.name}
                className="flex flex-col justify-between rounded-3xl border border-[#E9DCE3] bg-white p-7 shadow-[0_10px_30px_-20px_rgba(49,8,23,0.22)]"
              >
                <blockquote className="text-sm leading-relaxed text-[#3E3548]">
                  &ldquo;{t.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-7 flex items-center gap-3.5 border-t border-[#F0E5EB] pt-5">
                  <img
                    src={t.avatar}
                    alt={`${t.name} portrait`}
                    referrerPolicy="no-referrer"
                    className="h-12 w-12 rounded-full object-cover ring-2 ring-[#F8E8DC]"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-[Outfit] text-sm font-bold text-[#17131D]">
                      {t.name}
                    </p>
                    <p className="truncate text-xs text-[#6A5F72]">{t.role}</p>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>

          {/* Cinematic Closing CTA Card */}
          <div className="dl-hero-canvas relative mt-20 overflow-hidden rounded-[2.25rem] border border-[#F8E8DC]/18 p-10 text-[#FFF8F4] shadow-[0_30px_80px_-24px_rgba(49,8,23,0.65)] sm:p-14">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 right-10 h-64 w-64 rounded-full bg-[#FF4D6D]/25 blur-[90px]"
            />
            <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <h2 className="font-[Outfit] text-3xl font-extrabold tracking-tight text-[#FFF8F4] sm:text-4xl">
                  Ready to join the loop that{' '}
                  <span className="dl-text-gradient">connects lives?</span>
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#D8C7F2]/85 sm:text-base">
                  Register your donor profile or submit a structured blood request with complete
                  privacy controls and live response tracking.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('donor-register')}
                  className="dl-btn-primary cursor-pointer rounded-2xl px-6 py-3.5 text-sm font-bold text-white transition-all hover:-translate-y-0.5"
                >
                  BECOME A DONOR
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('blood-requests')}
                  className="cursor-pointer rounded-2xl border border-[#F8E8DC]/24 bg-white/10 px-6 py-3.5 text-sm font-bold text-[#FFF8F4] backdrop-blur-md transition-all hover:bg-white/16"
                >
                  BROWSE REQUESTS
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
