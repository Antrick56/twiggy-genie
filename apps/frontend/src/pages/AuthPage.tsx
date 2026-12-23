import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Check, Sparkles } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = [
  { id: 'veg', label: 'Vegetarian' },
  { id: 'nonveg', label: 'Non-Veg' },
  { id: 'jain', label: 'Jain' },
  { id: 'eggetarian', label: 'Eggetarian' },
];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export function AuthPage() {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>(
    searchParams.get('mode') === 'register' ? 'register' : 'login',
  );
  const { setSession } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('Indiranagar 100ft Road');
  const [diet, setDiet] = useState('veg');
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState(500);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        setSession(res.user, res.token);
      } else {
        const res = await api.register({
          name,
          email,
          password,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || 500,
        });
        setSession(res.user, res.token);
      }
      navigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <Navbar />
      <main className="mx-auto max-w-lg px-4 py-12">
        <div className="rounded-2xl border border-[#E5E0D7] bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-center gap-2 text-[#1B6B4A]">
            <Sparkles className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">Twiggy Genie Account</span>
          </div>
          <h1 className="mt-2 font-serif text-2xl font-semibold text-[#1C1B18]">
            {mode === 'login' ? 'Welcome back' : 'Create your dining profile'}
          </h1>
          <p className="mt-1 text-sm text-[#5F5B53]">
            {mode === 'login'
              ? 'Sign in to access Genie chat, saved preferences, and live orders.'
              : 'Your dietary & allergen preferences are enforced automatically on every order.'}
          </p>

          <div className="mt-6 grid grid-cols-2 rounded-xl bg-[#F2EFE9] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition ${
                mode === 'login' ? 'bg-white text-[#1C1B18] shadow-xs' : 'text-[#5F5B53]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition ${
                mode === 'register' ? 'bg-white text-[#1C1B18] shadow-xs' : 'text-[#5F5B53]'
              }`}
            >
              Create account
            </button>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-[#5F5B53]">Full name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Email address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5F5B53]">Password</label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
              />
            </div>

            {mode === 'register' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5F5B53]">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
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
                      Default budget (₹)
                    </label>
                    <input
                      type="number"
                      min={50}
                      max={50000}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5F5B53]">Delivery address</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DED8CC] bg-[#FAF8F5] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B6B4A] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5F5B53]">Dietary preference</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {DIETS.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDiet(d.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                          diet === d.id
                            ? 'border-[#1B6B4A] bg-[#EAF3EE] text-[#1B6B4A]'
                            : 'border-[#E5E0D7] bg-[#FAF8F5] text-[#5F5B53]'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#5F5B53]">
                    Allergens to block (strictly enforced)
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? 'border-[#1B6B4A] bg-[#1B6B4A] text-white'
                              : 'border-[#E5E0D7] bg-[#FAF8F5] text-[#5F5B53] hover:border-[#C5BEB0]'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                          {a.replace('_', ' ')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 w-full rounded-xl bg-[#1B6B4A] py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-[#145339] disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign in to Twiggy Genie'
                  : 'Create account & launch Genie'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
