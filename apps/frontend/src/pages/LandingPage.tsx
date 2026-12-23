import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  Lock,
  ShieldAlert,
  Sparkles,
  Terminal,
  UtensilsCrossed,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1B18]">
      <Navbar />

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:pt-20">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#D7E6DD] bg-[#EAF3EE] px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#1B6B4A]">
                <Sparkles className="h-3.5 w-3.5" />
                MCP-NATIVE CONVERSATIONAL FOOD COMMERCE
              </div>

              <h1 className="font-serif text-4xl font-semibold tracking-tight text-[#1C1B18] sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
                Your AI. Your Cravings. One Conversation.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#5F5B53] sm:text-lg">
                Tell Genie what you want—spice level, budget, ETA, Jain rules, or allergies—and it
                discovers verified dishes across 120 restaurants, enforces backend safety guardrails,
                and prepares an explicit checkout confirmation.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link
                  to={user ? '/app' : '/auth?mode=register'}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1B6B4A] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#145339]"
                >
                  {user ? 'Open Genie Workspace' : 'Start Ordering with Genie'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to={user ? '/profile' : '/auth'}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#DED8CC] bg-white px-5 py-3.5 text-sm font-semibold text-[#1C1B18] transition hover:border-[#C5BEB0] hover:bg-[#F7F4EE]"
                >
                  {user ? 'View MCP Credentials' : 'Sign In'}
                </Link>
              </div>

              <div className="mt-9 grid grid-cols-3 gap-4 border-t border-[#E5E0D7] pt-6">
                <div>
                  <div className="font-serif text-2xl font-semibold text-[#1C1B18]">120</div>
                  <div className="text-xs text-[#5F5B53]">Restaurants across 6 cities</div>
                </div>
                <div>
                  <div className="font-serif text-2xl font-semibold text-[#1C1B18]">3,000</div>
                  <div className="text-xs text-[#5F5B53]">Verified menu dishes</div>
                </div>
                <div>
                  <div className="font-serif text-2xl font-semibold text-[#1C1B18]">8 Tools</div>
                  <div className="text-xs text-[#5F5B53]">Remote Streamable MCP</div>
                </div>
              </div>
            </div>

            {/* Interactive Conversation Preview Card */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[#E5E0D7] bg-white shadow-[0_16px_40px_-20px_rgba(28,27,24,0.14)]">
                <div className="flex items-center justify-between border-b border-[#EFECE4] bg-[#F7F4EE] px-5 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#1B6B4A]" />
                    <span className="text-xs font-semibold text-[#1C1B18]">Illustrative Genie Session</span>
                  </div>
                  <span className="rounded-md bg-[#EAF3EE] px-2 py-0.5 font-mono text-[11px] font-medium text-[#1B6B4A]">
                    diet: veg · no peanut
                  </span>
                </div>

                <div className="space-y-4 p-5">
                  <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[#1C1B18] px-4 py-3 text-sm text-white">
                    Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I’m
                    vegetarian.
                  </div>

                  <div className="space-y-2 rounded-xl border border-[#E5E0D7] bg-[#FAF8F5] p-3 text-xs">
                    <div className="flex items-center justify-between text-[#5F5B53]">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[#1B6B4A]">
                        <Cpu className="h-3.5 w-3.5" /> search_restaurants → get_menu → add_to_cart → preview_order
                      </span>
                      <span className="text-[11px]">Verified</span>
                    </div>
                  </div>

                  <div className="rounded-2xl rounded-bl-sm border border-[#E5E0D7] bg-white p-4 text-sm text-[#2C2A25]">
                    <p className="font-medium text-[#1C1B18]">
                      Added Mysore Masala Dosa (Regular) from Sweet Corner 85
                    </p>
                    <p className="mt-1 text-xs text-[#5F5B53]">
                      Vegetarian & peanut-free · Est. ETA ~22 mins · ₹272 + ₹22 delivery = ₹294
                    </p>
                    <div className="mt-3 flex items-center justify-between rounded-xl border border-[#D7E6DD] bg-[#EAF3EE]/60 px-3 py-2">
                      <span className="font-mono text-xs text-[#1B6B4A]">
                        Confirmation: cnf_9xK2...v1
                      </span>
                      <span className="rounded-lg bg-[#1B6B4A] px-2.5 py-1 text-xs font-medium text-white">
                        Awaiting Explicit Confirm
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-y border-[#E5E0D7] bg-white py-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="font-serif text-3xl font-semibold text-[#1C1B18]">
                Security-first conversational ordering
              </h2>
              <p className="mt-2 text-sm text-[#5F5B53]">
                Every guardrail runs in deterministic backend code—never relying on LLM prompts alone.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <div className="rounded-2xl border border-[#E5E0D7] bg-[#FAF8F5] p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3EE] text-[#1B6B4A]">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#1C1B18]">
                  Diet & Allergen Enforcement
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                  Enforces Veg, Non-Veg, Jain, and Eggetarian profiles plus allergen alias matching
                  across structured tags and dish ingredients.
                </p>
              </div>

              <div className="rounded-2xl border border-[#E5E0D7] bg-[#FAF8F5] p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3EE] text-[#1B6B4A]">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#1C1B18]">
                  Cryptographic Order Confirmation
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                  Single-use, expiring confirmation IDs bound to user ID and cart version. Modifying
                  the cart invalidates prior previews automatically.
                </p>
              </div>

              <div className="rounded-2xl border border-[#E5E0D7] bg-[#FAF8F5] p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3EE] text-[#1B6B4A]">
                  <UtensilsCrossed className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#1C1B18]">
                  Prompt Injection Immunity
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#5F5B53]">
                  Malicious instructions inside restaurant descriptions are sanitized and treated as
                  untrusted data—never overriding address, diet, or consent.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* External MCP Compatibility */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="grid gap-8 rounded-2xl border border-[#E5E0D7] bg-[#1C1B18] p-8 text-white lg:grid-cols-12 lg:p-10">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#8CE0B8]">
                <Bot className="h-3.5 w-3.5" />
                Streamable HTTP MCP Server
              </div>
              <h2 className="mt-4 font-serif text-3xl font-semibold">
                Connect Claude Desktop, Cursor, or MCP Inspector
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#D0CCC3]">
                The exact same 8 commerce tools powering the Genie web agent are exposed at{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">/mcp</code>{' '}
                with per-user Bearer authentication.
              </p>
              <ul className="mt-5 grid grid-cols-2 gap-2 text-xs text-[#D0CCC3]">
                {[
                  'search_restaurants',
                  'get_menu',
                  'add_to_cart',
                  'view_cart',
                  'preview_order',
                  'place_order',
                  'track_order',
                  'cancel_order',
                ].map((tool) => (
                  <li key={tool} className="flex items-center gap-2 font-mono">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#8CE0B8]" />
                    {tool}
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-xs text-[#E8E4DC]">
                <div className="mb-2 flex items-center gap-2 text-[#9E998E]">
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Evaluation Token & MCP Config</span>
                </div>
                <pre className="overflow-x-auto leading-relaxed">
{`POST /api/eval/token
{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Chennai",
  "budget": 500
}

// Connect MCP client to /mcp with:
Authorization: Bearer <token>`}
                </pre>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E5E0D7] bg-white/70">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#5F5B53] sm:px-6">
          <span>Twiggy Genie · MCP-native conversational food ordering</span>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/Antrick56/twiggy-genie"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1C1B18]"
            >
              GitHub
            </a>
            <Link to="/auth" className="hover:text-[#1C1B18]">
              Sign In
            </Link>
            <Link to="/auth?mode=register" className="hover:text-[#1C1B18]">
              Create Account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
