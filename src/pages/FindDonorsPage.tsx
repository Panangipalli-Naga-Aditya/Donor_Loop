import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crosshair,
  LayoutGrid,
  List,
  Lock,
  Mail,
  MapPin,
  MessageSquareLock,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { listPublicDonors } from '../lib/firestoreData';
import { BLOOD_GROUPS, formatRelativeTime } from '../lib/compatibility';
import type { BloodGroup, ChatParticipantMeta, PageRoute, PublicDonor } from '../types';

interface FindDonorsPageProps {
  initialBloodGroup?: BloodGroup | '';
  onNavigate: (page: PageRoute, opts?: { bloodGroup?: BloodGroup }) => void;
  onOpenMap?: (donor: PublicDonor) => void;
  onOpenChat?: (peer: ChatParticipantMeta, subject: string, bloodGroup?: BloodGroup) => void;
}

export function FindDonorsPage({
  initialBloodGroup = '',
  onNavigate,
  onOpenMap,
  onOpenChat,
}: FindDonorsPageProps) {
  const [donors, setDonors] = useState<PublicDonor[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | ''>(initialBloodGroup);
  const [city, setCity] = useState('');
  const [availability, setAvailability] = useState('');
  const [includeCompatible, setIncludeCompatible] = useState(true);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBloodGroup(initialBloodGroup);
  }, [initialBloodGroup]);

  const loadDonors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listPublicDonors({
        bloodGroup,
        city,
        availability,
        q: search.trim(),
        includeCompatible: Boolean(bloodGroup && includeCompatible),
      });
      setDonors(data.donors);
      setCities(data.cities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load donors.');
    } finally {
      setLoading(false);
    }
  }, [bloodGroup, city, availability, search, includeCompatible]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDonors();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadDonors]);

  const clearFilters = () => {
    setBloodGroup('');
    setCity('');
    setAvailability('');
    setSearch('');
  };

  return (
    <div className="bg-[#FFF8F4]">
      {/* Dark atmospheric header banner */}
      <div className="dl-dark-band -mt-20 pt-28 pb-12 text-[#FFF8F4]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 px-4 sm:px-6 md:flex-row md:items-end lg:px-8">
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-[#FF8298] uppercase">
              Privacy-Protected Directory
            </p>
            <h1 className="mt-2 font-[Outfit] text-3xl font-bold tracking-tight text-[#FFF8F4] sm:text-4xl">
              Find Registered Donors
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#D8C7F2]/80">
              Browse registered community donors with street address lookup, live Google Maps
              directions, phone contact, and end-to-end encrypted direct chat.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onNavigate('request-blood', bloodGroup ? { bloodGroup } : undefined)
            }
            className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 self-start rounded-xl px-5 py-3 text-sm font-semibold text-white transition-all hover:-translate-y-0.5 md:self-auto"
          >
            <UserPlus className="h-4 w-4" />
            Raise Blood Request
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Filters Toolbar */}
        <div className="rounded-2xl border border-[#E9DCE3] bg-white p-5 shadow-[0_10px_30px_-20px_rgba(49,8,23,0.2)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9F92A8]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by donor ID, district, or city..."
                aria-label="Search donors"
                className="w-full rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] py-2.5 pr-4 pl-10 text-sm text-[#17131D] transition-colors focus:border-[#D7193F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-label="Filter by city"
                className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:bg-white focus:outline-none"
              >
                <option value="">All cities</option>
                {cities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
                aria-label="Filter by availability"
                className="rounded-xl border border-[#E9DCE3] bg-[#FFF8F4] px-3 py-2.5 text-sm text-[#17131D] focus:border-[#D7193F] focus:bg-white focus:outline-none"
              >
                <option value="">Any availability</option>
                <option value="Available">Available</option>
                <option value="Temporarily Unavailable">Temporarily Unavailable</option>
              </select>

              <div className="flex items-center rounded-xl bg-[#F4ECEE] p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Card grid view"
                  className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                    viewMode === 'grid' ? 'bg-[#310817] text-white shadow-sm' : 'text-[#6A5F72]'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="Table view"
                  className={`cursor-pointer rounded-lg p-1.5 transition-colors ${
                    viewMode === 'table' ? 'bg-[#310817] text-white shadow-sm' : 'text-[#6A5F72]'
                  }`}
                >
                  <List className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#F0E5EB] pt-4">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setBloodGroup('')}
                className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  bloodGroup === ''
                    ? 'bg-[#310817] text-[#FFF8F4]'
                    : 'bg-[#FFF8F4] text-[#4B4453] hover:bg-[#F8E8DC]'
                }`}
              >
                All Groups
              </button>
              {BLOOD_GROUPS.map((bg) => (
                <button
                  key={bg}
                  type="button"
                  onClick={() => setBloodGroup(bg)}
                  className={`cursor-pointer rounded-xl px-3.5 py-1.5 font-mono text-xs font-semibold transition-all ${
                    bloodGroup === bg
                      ? 'dl-btn-primary text-white'
                      : 'bg-[#FFF8F4] text-[#3E3548] hover:bg-[#F8E8DC] hover:text-[#D7193F]'
                  }`}
                >
                  {bg}
                </button>
              ))}
            </div>

            {bloodGroup && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#4B4453]">
                <input
                  type="checkbox"
                  checked={includeCompatible}
                  onChange={(e) => setIncludeCompatible(e.target.checked)}
                  className="h-4 w-4 accent-[#D7193F]"
                />
                Include potentially compatible groups (blood bank confirmation required)
              </label>
            )}
          </div>
        </div>

        {/* Summary */}
        <div className="mt-6 flex items-center justify-between text-xs text-[#6A5F72]">
          <p className="tabular-nums">
            Showing {donors.length} registered {donors.length === 1 ? 'donor' : 'donors'}
            {bloodGroup ? ` for ${bloodGroup}` : ''} · Privacy-masked public directory
          </p>
          {(bloodGroup || city || availability || search) && (
            <button
              type="button"
              onClick={clearFilters}
              className="cursor-pointer font-semibold text-[#D7193F] hover:text-[#310817]"
            >
              Reset filters
            </button>
          )}
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-[#FDA4AF] bg-[#FFF1F2] p-4 text-sm text-[#9F1239]">
            {error}
          </div>
        )}

        {loading && (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-44 animate-pulse rounded-2xl border border-[#E9DCE3] bg-white p-5"
              />
            ))}
          </div>
        )}

        {!loading && !error && donors.length === 0 && (
          <div className="mt-6 rounded-2xl border border-[#E9DCE3] bg-white p-12 text-center">
            <p className="font-[Outfit] text-lg font-semibold text-[#17131D]">
              No matching donors found
            </p>
            <p className="mt-1 text-sm text-[#6A5F72]">
              Try broadening your city filter or enabling potentially compatible blood groups.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="dl-btn-primary mt-5 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
            >
              Show all donors
            </button>
          </div>
        )}

        {!loading && !error && donors.length > 0 && viewMode === 'grid' && (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {donors.map((d) => {
              const isAvailable = d.availability === 'Available';
              return (
                <article
                  key={d.id}
                  className="group flex flex-col justify-between rounded-2xl border border-[#E9DCE3] bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D7193F]/40 hover:shadow-[0_18px_38px_-18px_rgba(49,8,23,0.28)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs text-[#6A5F72]">
                          {d.id}
                          {d.matchType === 'exact' && (
                            <span className="ml-2 font-sans font-semibold text-[#16A34A]">
                              Exact match
                            </span>
                          )}
                          {d.matchType === 'compatible' && (
                            <span className="ml-2 font-sans font-semibold text-[#92400E]">
                              Compatible group
                            </span>
                          )}
                        </p>
                        <h2 className="mt-1 font-[Outfit] text-lg font-bold text-[#17131D]">
                          {d.displayName}
                        </h2>
                      </div>
                      <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#310817] to-[#D7193F] font-[Outfit] text-lg font-bold text-[#FFF8F4] shadow-sm">
                        {d.bloodGroup}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2 text-xs text-[#4B4453]">
                      <p className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#D7193F]" />
                        <span>
                          {d.address || `${d.district}, ${d.city}, ${d.state}`}
                          {d.lat != null && d.lng != null && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                              <Crosshair className="h-2.5 w-2.5" />
                              GPS
                            </span>
                          )}
                        </span>
                      </p>
                      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        {d.mobile ? (
                          <a
                            href={`tel:${d.mobile.replace(/\s+/g, '')}`}
                            className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#17131D] hover:text-[#D7193F]"
                          >
                            <Phone className="h-3.5 w-3.5 text-[#16A34A]" />
                            {d.mobile}
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#6A5F72]">
                            <Lock className="h-3 w-3" />
                            Sign in to view phone
                          </span>
                        )}
                        {d.email && (
                          <span className="inline-flex items-center gap-1 truncate text-[#6A5F72]">
                            <Mail className="h-3 w-3" />
                            {d.email}
                          </span>
                        )}
                      </p>
                      <p className="flex items-center gap-2">
                        {isAvailable ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                        )}
                        <span className={isAvailable ? 'font-semibold text-[#166534]' : 'text-[#92400E]'}>
                          {d.availability}
                        </span>
                        <span className="text-[#CBD5E1]">·</span>
                        <span>Prefers {d.preferredContact}</span>
                      </p>
                      {d.verifiedByCoordinator && (
                        <p className="flex items-center gap-2 text-[#4B4453]">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                          <span>Reviewed by coordinator</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 space-y-2.5 border-t border-[#F0E5EB] pt-3.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenMap && (
                        <button
                          type="button"
                          onClick={() => onOpenMap(d)}
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#310817]/15 bg-[#FFF8F4] px-3 py-2 font-semibold text-[#310817] transition hover:border-[#D7193F] hover:text-[#D7193F]"
                        >
                          <Navigation className="h-3.5 w-3.5" />
                          Directions
                        </button>
                      )}
                      {onOpenChat && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenChat(
                              {
                                uid: d.ownerId || d.id,
                                name: d.displayName,
                                role: 'donor',
                                bloodGroup: d.bloodGroup,
                                refId: d.id,
                                isDemo: d.isDemo,
                              },
                              `Donor coordination (${d.bloodGroup})`,
                              d.bloodGroup,
                            )
                          }
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#16A34A]/30 bg-[#F0FDF4] px-3 py-2 font-semibold text-[#166534] transition hover:bg-[#16A34A] hover:text-white"
                        >
                          <MessageSquareLock className="h-3.5 w-3.5" />
                          Encrypted Chat
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#6A5F72] tabular-nums">
                        {d.completedConnections} completed · {formatRelativeTime(d.lastUpdatedAt)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('request-blood', { bloodGroup: d.bloodGroup })}
                        className="cursor-pointer font-semibold text-[#D7193F] hover:text-[#310817]"
                      >
                        Request
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && !error && donors.length > 0 && viewMode === 'table' && (
          <div className="mt-5 overflow-hidden rounded-2xl border border-[#E9DCE3] bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E9DCE3] bg-[#310817] text-xs font-semibold text-[#F8E8DC]">
                  <tr>
                    <th className="px-4 py-3.5">Donor ID</th>
                    <th className="px-4 py-3.5">Name</th>
                    <th className="px-4 py-3.5">Group</th>
                    <th className="px-4 py-3.5">Address &amp; Phone</th>
                    <th className="px-4 py-3.5">Availability</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0E5EB]">
                  {donors.map((d) => (
                    <tr key={d.id} className="transition-colors hover:bg-[#FFF8F4]">
                      <td className="px-4 py-3.5 font-mono text-xs text-[#6A5F72]">{d.id}</td>
                      <td className="px-4 py-3.5 font-medium text-[#17131D]">
                        {d.displayName}
                        {d.verifiedByCoordinator && (
                          <span className="ml-2 text-xs font-normal text-[#16A34A]">Verified</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-[#D7193F]">
                        {d.bloodGroup}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#4B4453]">
                        <div>
                          {d.address || `${d.district}, ${d.city}`}
                          {d.lat != null && d.lng != null && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
                              <Crosshair className="h-2.5 w-2.5" />
                              GPS
                            </span>
                          )}
                        </div>
                        {d.mobile && <div className="font-mono text-[#166534]">{d.mobile}</div>}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span
                          className={
                            d.availability === 'Available'
                              ? 'font-semibold text-[#166534]'
                              : 'text-[#92400E]'
                          }
                        >
                          {d.availability}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          {onOpenMap && (
                            <button
                              type="button"
                              onClick={() => onOpenMap(d)}
                              className="cursor-pointer rounded-lg border border-[#310817]/15 px-2.5 py-1 text-xs font-semibold text-[#310817] hover:border-[#D7193F] hover:text-[#D7193F]"
                            >
                              Map
                            </button>
                          )}
                          {onOpenChat && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenChat(
                                  {
                                    uid: d.ownerId || d.id,
                                    name: d.displayName,
                                    role: 'donor',
                                    bloodGroup: d.bloodGroup,
                                    refId: d.id,
                                    isDemo: d.isDemo,
                                  },
                                  `Donor coordination (${d.bloodGroup})`,
                                  d.bloodGroup,
                                )
                              }
                              className="cursor-pointer rounded-lg border border-[#16A34A]/30 bg-[#F0FDF4] px-2.5 py-1 text-xs font-semibold text-[#166534] hover:bg-[#16A34A] hover:text-white"
                            >
                              Chat
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
