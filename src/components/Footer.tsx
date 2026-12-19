import { Globe, Mail, MapPin, Phone, Share2 } from 'lucide-react';
import type { PageRoute } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  onNavigate: (page: PageRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="dl-dark-band relative overflow-hidden border-t border-[#F8E8DC]/12 text-[#D8C7F2]/80">
      <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand column */}
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4D6D]"
            >
              <BrandLogo size={32} inverted />
            </button>
            <p className="text-sm leading-relaxed text-[#D8C7F2]/72">
              Every Drop Connects Lives. A next-generation blood donation coordination platform
              helping communities organize requests, protect donor privacy, and track every response
              until closure.
            </p>
            <div className="flex items-center gap-2.5 pt-1">
              {[
                { label: 'Contact DonorLoop website', icon: Globe, target: 'contact' as PageRoute },
                { label: 'Email DonorLoop', icon: Mail, target: 'contact' as PageRoute },
                { label: 'Explore workflow', icon: Share2, target: 'how-it-works' as PageRoute },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigate(item.target)}
                  aria-label={item.label}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[#F8E8DC]/15 bg-white/5 text-[#F8E8DC] transition-all hover:border-[#FF4D6D]/60 hover:bg-[#FF4D6D]/15 hover:text-white"
                >
                  <item.icon className="h-4 w-4" />
                </button>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-[Outfit] text-sm font-semibold tracking-wide text-[#FFF8F4]">
              Platform
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                ['Home', 'home'],
                ['About Us', 'about'],
                ['How It Works', 'how-it-works'],
                ['Find Donors', 'find-donors'],
                ['Blood Requests', 'blood-requests'],
                ['Request Blood', 'request-blood'],
              ].map(([label, route]) => (
                <li key={route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(route as PageRoute)}
                    className="cursor-pointer text-[#D8C7F2]/72 transition-colors hover:text-[#FFF8F4]"
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h3 className="font-[Outfit] text-sm font-semibold tracking-wide text-[#FFF8F4]">
              Trust &amp; Policies
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                ['Privacy Policy', 'privacy'],
                ['Terms & Conditions', 'terms'],
                ['Medical Coordination Disclaimer', 'disclaimer'],
                ['Become a Donor', 'donor-register'],
                ['Contact Desk', 'contact'],
              ].map(([label, route]) => (
                <li key={route}>
                  <button
                    type="button"
                    onClick={() => onNavigate(route as PageRoute)}
                    className="cursor-pointer text-[#D8C7F2]/72 transition-colors hover:text-[#FFF8F4]"
                  >
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="font-[Outfit] text-sm font-semibold tracking-wide text-[#FFF8F4]">
              Coordination Desk
            </h3>
            <ul className="mt-4 space-y-3 text-sm text-[#D8C7F2]/75">
              <li className="flex items-start gap-2.5">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8298]" />
                <span>coordination@donorloop.example</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8298]" />
                <span className="tabular-nums">+91 40 0000 0000 (Demo)</span>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8298]" />
                <span>Community Health Innovation Hub, Hyderabad &amp; Visakhapatnam</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 rounded-2xl border border-[#F8E8DC]/12 bg-[#17131D]/55 px-5 py-4 text-xs leading-relaxed text-[#D8C7F2]/75 backdrop-blur-sm">
          <strong className="font-semibold text-[#F8E8DC]">Medical Coordination Notice:</strong>{' '}
          DonorLoop is a community coordination platform, not a medical service or blood bank. All
          donor eligibility screening, blood compatibility testing, and transfusion decisions must
          be performed solely by qualified healthcare professionals and licensed blood banks.
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-4 border-t border-[#F8E8DC]/10 pt-6 text-xs text-[#D8C7F2]/55 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} DonorLoop · SHORe 5th Edition Vibe Coding Competition.</p>
          <p>Seeded profiles, requests, and metrics are fictional demonstration data.</p>
        </div>
      </div>
    </footer>
  );
}
