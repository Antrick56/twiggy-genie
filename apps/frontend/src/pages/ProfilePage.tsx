import React, { useState } from 'react';
import { Check, Copy, KeyRound, Save, Terminal } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { api, apiUrl } from '../lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = ['veg', 'nonveg', 'jain', 'eggetarian'] as const;
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export function ProfilePage() {
  const { user, token, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '');
  const [diet, setDiet] = useState(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [defaultBudget, setDefaultBudget] = useState(user?.defaultBudget ?? 500);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.updateProfile({
        name,
        city,
        address,
        diet,
        allergens,
        defaultBudget: Number(defaultBudget),
      });
      await refreshProfile();
      setMessage('Profile & dietary guardrails saved.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const resolvedApiBase = apiUrl('/mcp');
  const mcpEndpoint = resolvedApiBase.startsWith('http')
    ? resolvedApiBase
    : window.location.origin === 'http://localhost:5173'
      ? 'http://localhost:4000/mcp'
      : `${window.location.origin}${resolvedApiBase}`;
  const mcpConfigJson = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpEndpoint,
          headers: {
            Authorization: `Bearer ${token ?? '<your-token>'}`,
          },
        },
      },
    },
    null,
    2,
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(mcpConfigJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <h1 className="font-serif text-3xl font-semibold text-[#1C1B18]">Profile & Guardrails</h1>
        <p className="mt-1 text-sm text-[#5F5B53]">
          Manage your delivery address, dietary rules, allergen blocks, budget, and external MCP
          credentials.
        </p>

        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSave}
            className="min-w-0 space-y-4 rounded-2xl border border-[#E5E0D7] bg-white p-6 lg:col-span-7"
          >
            {message && (
              <div className="rounded-xl border border-[#D7E6DD] bg-[#EAF3EE] px-3.5 py-2 text-xs font-medium text-[#1B6B4A]">
                {message}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2 text-sm outline-none focus:border-[#1B6B4A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5F5B53]">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2 text-sm outline-none focus:border-[#1B6B4A]"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5F5B53]">
                  Default Budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  value={defaultBudget}
                  onChange={(e) => setDefaultBudget(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2 text-sm outline-none focus:border-[#1B6B4A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Delivery Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2 text-sm outline-none focus:border-[#1B6B4A]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Diet</label>
              <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DIETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiet(d)}
                    className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize ${
                      diet === d
                        ? 'border-[#1B6B4A] bg-[#EAF3EE] text-[#1B6B4A]'
                        : 'border-[#E5E0D7] bg-[#FAF8F5] text-[#5F5B53]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Blocked Allergens</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {ALLERGENS.map((a) => {
                  const active = allergens.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => toggleAllergen(a)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${
                        active
                          ? 'border-[#1B6B4A] bg-[#1B6B4A] text-white'
                          : 'border-[#E5E0D7] bg-[#FAF8F5] text-[#5F5B53]'
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {a.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B6B4A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#145339] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </form>

          {/* External MCP Config */}
          <div className="min-w-0 rounded-2xl border border-[#E5E0D7] bg-[#1C1B18] p-6 text-white lg:col-span-5">
            <div className="flex items-center gap-2 text-[#8CE0B8]">
              <KeyRound className="h-4 w-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Remote MCP Access
              </span>
            </div>
            <h2 className="mt-2 font-serif text-xl font-semibold">
              Connect Claude Desktop or Cursor
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#D0CCC3]">
              Use this Streamable HTTP configuration with your personal Bearer token. All external
              MCP tool calls inherit your exact diet, allergen, and budget guardrails.
            </p>

            <div className="mt-4 min-w-0 rounded-xl border border-white/10 bg-black/40 p-3.5">
              <div className="mb-2 flex items-center justify-between text-[11px] text-[#9E998E]">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5" /> mcp-config.json
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded bg-white/10 px-2 py-1 text-white hover:bg-white/20"
                >
                  {copied ? <Check className="h-3 w-3 text-[#8CE0B8]" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="max-w-full overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#E8E4DC]">
                {mcpConfigJson}
              </pre>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
