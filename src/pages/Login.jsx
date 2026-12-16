import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, Phone, ArrowRight } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext';

export default function Login() {
  const { loginWithEmail, sendOtp, verifyOtp } = useCustomerAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/profile';

  const [mode, setMode] = useState('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginWithEmail({ email: email.trim(), password });
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in with email and password.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const normalized = phone.startsWith('+') ? phone.trim() : `+91${phone.replace(/\D/g, '')}`;
      await sendOtp(normalized);
      setPhone(normalized);
      setOtpSent(true);
    } catch (err) {
      setError(err?.message || 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyOtp(phone, otp.trim());
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Invalid or expired OTP.');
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
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#3D0C02]">Sign In</h1>
          <p className="text-sm text-gray-500">
            Access your orders, checkout faster, and track your 8+1 Loyalty rewards.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 bg-orange-50 rounded-xl">
          <button
            type="button"
            onClick={() => { setMode('email'); setError(''); }}
            className={`py-2 text-xs font-bold rounded-lg transition ${
              mode === 'email' ? 'bg-[#FF7900] text-white shadow' : 'text-[#3D0C02]'
            }`}
          >
            Email & Password
          </button>
          <button
            type="button"
            onClick={() => { setMode('otp'); setError(''); }}
            className={`py-2 text-xs font-bold rounded-lg transition ${
              mode === 'otp' ? 'bg-[#FF7900] text-white shadow' : 'text-[#3D0C02]'
            }`}
          >
            Phone OTP
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {mode === 'email' ? (
          <form onSubmit={handleEmailLogin} className="space-y-4">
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
              <label className="block text-xs font-bold text-gray-700 mb-1">Password</label>
              <div className="flex items-center border border-gray-200 rounded-xl px-3 bg-gray-50 focus-within:border-[#FF7900]">
                <Lock size={16} className="text-gray-400 mr-2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full py-3 bg-transparent text-sm outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#FF7900] hover:bg-[#e86d00] text-white font-bold text-sm flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In'}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : !otpSent ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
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
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#FF7900] hover:bg-[#e86d00] text-white font-bold text-sm transition disabled:opacity-60"
            >
              {loading ? 'Sending OTP...' : 'Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <input
              type="text"
              required
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="w-full py-3 px-4 border border-gray-200 rounded-xl text-center tracking-widest font-bold text-base bg-gray-50 outline-none focus:border-[#FF7900]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#FF7900] hover:bg-[#e86d00] text-white font-bold text-sm transition disabled:opacity-60"
            >
              {loading ? 'Verifying...' : 'Verify & Sign In'}
            </button>
          </form>
        )}

        <p className="text-center text-xs text-gray-500">
          New to The Biryani Heritage?{' '}
          <Link to="/register" state={location.state} className="font-bold text-[#FF7900] hover:underline">
            Create an Account
          </Link>
        </p>
      </div>
    </div>
  );
}
