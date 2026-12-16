import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, LogOut, Package, Save, User } from 'lucide-react';
import { useCustomerAuth } from '../context/CustomerAuthContext';

export default function Profile() {
  const { customer, loyalty, updateProfile, logout } = useCustomerAuth();
  const [fullName, setFullName] = useState(customer?.full_name || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setFullName(customer?.full_name || '');
    setEmail(customer?.email || '');
  }, [customer]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      await updateProfile({ fullName: fullName.trim(), email: email.trim() });
      setMessage('Profile updated successfully!');
    } catch (err) {
      setMessage(err?.message || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[82vh] bg-[#FDFBF7] pt-28 pb-16 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white rounded-3xl shadow-md border border-orange-100 p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-[#FFF3E8] text-[#FF7900] flex items-center justify-center">
              <User size={26} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#3D0C02]">
                {customer?.full_name || 'TBH Member'}
              </h1>
              <p className="text-sm text-gray-500">
                {customer?.phone} {customer?.email ? `• ${customer.email}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/my-orders"
              className="px-4 py-2 rounded-xl bg-orange-50 text-[#FF7900] font-bold text-xs flex items-center gap-1.5 hover:bg-orange-100"
            >
              <Package size={15} /> My Orders
            </Link>
            <button
              type="button"
              onClick={logout}
              className="px-4 py-2 rounded-xl border border-gray-200 text-gray-700 font-bold text-xs flex items-center gap-1.5 hover:bg-gray-50"
            >
              <LogOut size={15} /> Sign Out
            </button>
          </div>
        </div>

        <div className="bg-gradient-to-r from-[#3D0C02] to-[#6B1D09] text-white rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Award size={28} className="text-[#FF9E3D]" />
            <div>
              <p className="text-xs uppercase tracking-wider text-orange-200 font-bold">
                8 + 1 Free Loyalty Progress
              </p>
              <p className="text-lg font-extrabold">
                {loyalty?.isNinthOrderFree
                  ? 'Your 9th order reward is READY!'
                  : `${loyalty?.completedInCycle || 0} / 8 qualifying orders completed`}
              </p>
            </div>
          </div>
          <Link
            to="/menu"
            className="px-4 py-2 rounded-xl bg-[#FF7900] text-white font-bold text-xs uppercase tracking-wider"
          >
            Order Biryani
          </Link>
        </div>

        <form
          onSubmit={handleSave}
          className="bg-white rounded-3xl shadow-md border border-orange-100 p-6 sm:p-8 space-y-4"
        >
          <h2 className="text-lg font-extrabold text-[#3D0C02]">Account Details</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm outline-none focus:border-[#FF7900]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm outline-none focus:border-[#FF7900]"
              />
            </div>
          </div>
          {message && <p className="text-xs font-semibold text-emerald-700">{message}</p>}
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#FF7900] hover:bg-[#e86d00] text-white font-bold text-xs flex items-center gap-2 transition disabled:opacity-60"
          >
            <Save size={15} /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
