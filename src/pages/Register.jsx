import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, Phone, User, ArrowRight } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext';

export default function Register() {
  const { registerWithEmail } = useCustomerAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/profile';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await registerWithEmail({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
      });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to register account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[82vh] bg-[#FDFBF7] pt-28 pb-16 px-4 flex items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-orange-100 p-7 sm:p-9 space-y-6">
        <div className="text-center space-y-1.5">
          <span className="inline-block text-xs font-bold uppercase tracking-widest text-[#FF7900] bg-[#FFF3E8] px-3 py-1 rounded-full">
            TBH Customer Account
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#3D0C02]">Create Account</h1>
          <p className="text-sm text-gray-500">
            Register once across TBH to track orders and unlock your 9th order FREE reward.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleRegister} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Full Name</label>
            <div className="flex items-center border border-gray-200 rounded-xl px-3 bg-gray-50 focus-within:border-[#FF7900]">
              <User size={16} className="text-gray-400 mr-2" />
              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full py-3 bg-transparent text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
            <div className="flex items-center border border-gray-200 rounded-xl px-3 bg-gray-50 focus-within:border-[#FF7900]">
              <Mail size={16} className="text-gray-400 mr-2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full py-3 bg-transparent text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Mobile Number</label>
            <div className="flex items-center border border-gray-200 rounded-xl px-3 bg-gray-50 focus-within:border-[#FF7900]">
              <Phone size={16} className="text-gray-400 mr-2" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full py-3 bg-transparent text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Password</label>
            <div className="flex items-center border border-gray-200 rounded-xl px-3 bg-gray-50 focus-within:border-[#FF7900]">
              <Lock size={16} className="text-gray-400 mr-2" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full py-3 bg-transparent text-sm outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#FF7900] hover:bg-[#e86d00] text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            {loading ? 'Creating account...' : 'Create Account'}
            <ArrowRight size={16} />
          </button>
        </form>

        <p className="text-center text-xs text-gray-500">
          Already registered?{' '}
          <Link to="/login" state={location.state} className="font-bold text-[#FF7900] hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
