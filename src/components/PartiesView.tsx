import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Plus,
  PlusCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BusinessProfile, Party, PartyType } from '../types/borebill';
import { formatINR } from '../utils/billing';

type KhataEntryMode = 'increase_collect' | 'payment_in' | 'increase_pay' | 'payment_out';

interface PartiesViewProps {
  business: BusinessProfile;
  parties: Party[];
  onAddParty: (party: Party) => void;
  onEditParty?: (party: Party) => void;
  onDeleteParty?: (partyId: string) => void;
  onRecordPayment: (partyId: string, deltaAmount: number) => void;
}

const INDIAN_STATES = [
  'Gujarat (24)',
  'Maharashtra (27)',
  'Delhi (07)',
  'Karnataka (29)',
  'Tamil Nadu (33)',
  'Rajasthan (08)',
  'Uttar Pradesh (09)',
  'West Bengal (19)',
  'Telangana (36)',
  'Madhya Pradesh (23)',
];

export function PartiesView({
  business,
  parties,
  onAddParty,
  onEditParty,
  onDeleteParty,
  onRecordPayment,
}: PartiesViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | PartyType>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [editingPartyId, setEditingPartyId] = useState<string | null>(null);

  // Unified Khata Adjustment / Payment / Increase Balance Modal
  const [ledgerParty, setLedgerParty] = useState<Party | null>(null);
  const [entryMode, setEntryMode] = useState<KhataEntryMode>('increase_collect');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryError, setEntryError] = useState('');

  // Add / Edit party state
  const [name, setName] = useState('');
  const [type, setType] = useState<PartyType>('customer');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState(business.stateCode || 'Gujarat (24)');
  const [address, setAddress] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [error, setError] = useState('');

  const totals = useMemo(() => {
    const toCollect = parties.reduce((s, p) => (p.balance > 0 ? s + p.balance : s), 0);
    const toPay = parties.reduce((s, p) => (p.balance < 0 ? s + Math.abs(p.balance) : s), 0);
    return { toCollect, toPay };
  }, [parties]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      if (typeFilter !== 'all' && p.type !== typeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        p.gstin.toLowerCase().includes(q)
      );
    });
  }, [parties, search, typeFilter]);

  const openAddModal = () => {
    setEditingPartyId(null);
    setName('');
    setType('customer');
    setPhone('');
    setGstin('');
    setAddress('');
    setStateCode(business.stateCode || 'Gujarat (24)');
    setOpeningBalance('0');
    setError('');
    setAddOpen(true);
  };

  const openEditModal = (party: Party) => {
    setEditingPartyId(party.id);
    setName(party.name);
    setType(party.type);
    setPhone(party.phone);
    setGstin(party.gstin);
    setAddress(party.address);
    setStateCode(party.stateCode || business.stateCode || 'Gujarat (24)');
    setOpeningBalance(String(Math.abs(party.balance)));
    setError('');
    setAddOpen(true);
  };

  const openLedgerModal = (party: Party, mode: KhataEntryMode, prefillAmount = '') => {
    setLedgerParty(party);
    setEntryMode(mode);
    setEntryAmount(prefillAmount);
    setEntryError('');
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Party name is required.');
      return;
    }
    const rawBal = Math.max(0, Number(openingBalance) || 0);
    const signedBalance = type === 'supplier' ? -rawBal : rawBal;

    if (editingPartyId && onEditParty) {
      const existing = parties.find((p) => p.id === editingPartyId);
      const updatedParty: Party = {
        id: editingPartyId,
        ownerId: existing?.ownerId || business.ownerId,
        name: name.trim(),
        type,
        phone: phone.trim(),
        gstin: gstin.trim().toUpperCase(),
        address: address.trim(),
        stateCode,
        balance: signedBalance,
      };
      onEditParty(updatedParty);
    } else {
      const newParty: Party = {
        id: `party-${Date.now()}`,
        ownerId: business.ownerId,
        name: name.trim(),
        type,
        phone: phone.trim(),
        gstin: gstin.trim().toUpperCase(),
        address: address.trim(),
        stateCode,
        balance: signedBalance,
      };
      onAddParty(newParty);
    }

    setAddOpen(false);
    setEditingPartyId(null);
  };

  const computeDelta = (mode: KhataEntryMode, amt: number): number => {
    switch (mode) {
      case 'increase_collect':
        // Increase amount to collect from customer (+ balance)
        return amt;
      case 'payment_in':
        // Customer paid money back (- balance)
        return -amt;
      case 'increase_pay':
        // Increase amount to pay supplier (- balance)
        return -amt;
      case 'payment_out':
        // Paid supplier (+ balance toward 0)
        return amt;
    }
  };

  const handleRecordKhataEntry = (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError('');
    if (!ledgerParty) return;
    const amt = Number(entryAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setEntryError('Enter a valid amount greater than ₹0.');
      return;
    }
    const delta = computeDelta(entryMode, amt);
    onRecordPayment(ledgerParty.id, delta);
    setLedgerParty(null);
    setEntryAmount('');
  };

  const previewNewBalance = useMemo(() => {
    if (!ledgerParty) return 0;
    const amt = Number(entryAmount);
    if (!Number.isFinite(amt) || amt <= 0) return ledgerParty.balance;
    return Number((ledgerParty.balance + computeDelta(entryMode, amt)).toFixed(2));
  }, [ledgerParty, entryAmount, entryMode]);

  return (
    <div className="space-y-5">
      {/* Khata Summary Strip */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#ECEEF5] shadow-xs">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-semibold text-slate-500">Total Parties</p>
          <p className="text-2xl font-extrabold font-mono tabular-nums text-[#17182B] mt-1">
            {parties.length}
          </p>
        </div>
        <div className="p-4 sm:p-5 bg-[#F2FBF5]/60">
          <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
            To Collect (Customers)
          </p>
          <p
            data-testid="parties-total-to-collect"
            className="text-2xl font-extrabold font-mono tabular-nums text-[#15803D] mt-1"
          >
            {formatINR(totals.toCollect)}
          </p>
        </div>
        <div className="p-4 sm:p-5 bg-[#FFF5F5]/60">
          <p className="text-xs font-semibold text-red-700 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5 text-red-600" />
            To Pay (Suppliers)
          </p>
          <p
            data-testid="parties-total-to-pay"
            className="text-2xl font-extrabold font-mono tabular-nums text-[#DC2626] mt-1"
          >
            {formatINR(totals.toPay)}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search party name, phone, GSTIN"
              aria-label="Search parties"
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#E6E8F0] rounded-xl focus:outline-none focus:border-[#5643E8]"
            />
          </div>
          <div className="flex items-center gap-0.5 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-xl">
            {(['all', 'customer', 'supplier'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                  typeFilter === t
                    ? 'bg-white text-[#4C3CCE] shadow-xs'
                    : 'text-slate-600 hover:text-[#17182B]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          data-testid="add-party-btn"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#5643E8] text-white text-sm font-bold rounded-xl hover:bg-[#4C3CCE] whitespace-nowrap transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          Add Party
        </button>
      </div>

      {/* Parties Table */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#ECEEF5] bg-[#F8F9FD] text-[11px] uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4 text-left font-semibold">Party Name</th>
                <th className="py-3 px-3 text-left font-semibold">Type</th>
                <th className="py-3 px-3 text-left font-semibold">Mobile &amp; GSTIN</th>
                <th className="py-3 px-3 text-left font-semibold">State</th>
                <th className="py-3 px-3 text-right font-semibold">Balance</th>
                <th className="py-3 px-4 text-right font-semibold">Khata Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4 text-center">
                    <p className="text-sm font-semibold text-slate-700">
                      {parties.length === 0
                        ? 'No customers or suppliers added yet.'
                        : 'No parties match your current search or filter.'}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Add customers to track To Collect (Udhaar) balances or suppliers to track To Pay dues.
                    </p>
                    <button
                      type="button"
                      onClick={openAddModal}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-[#5643E8] hover:bg-[#4C3CCE] text-white text-xs font-bold rounded-full transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add First Party Manually
                    </button>
                  </td>
                </tr>
              ) : (
                filtered.map((party) => (
                  <tr key={party.id} className="hover:bg-[#F8F7FF]/60 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-[#17182B]">{party.name}</div>
                      {party.address && (
                        <div className="text-xs text-slate-500 truncate max-w-xs">{party.address}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-xs">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md font-semibold capitalize ${
                          party.type === 'customer'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {party.type}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-mono text-xs text-slate-600">
                      <div>{party.phone || '—'}</div>
                      <div className="text-slate-400">{party.gstin || 'Unregistered'}</div>
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      {party.stateCode}
                    </td>
                    <td
                      data-testid={`party-balance-${party.id}`}
                      className="py-3.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap"
                    >
                      {party.balance > 0 ? (
                        <span className="text-[#15803D]">
                          {formatINR(party.balance)}{' '}
                          <span className="text-[10px] font-sans font-semibold">To Collect</span>
                        </span>
                      ) : party.balance < 0 ? (
                        <span className="text-[#DC2626]">
                          {formatINR(Math.abs(party.balance))}{' '}
                          <span className="text-[10px] font-sans font-semibold">To Pay</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">₹0.00 Settled</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {/* Primary: Increase Balance To Collect (+ Udhaar / Due) */}
                        <button
                          type="button"
                          data-testid={`increase-collect-btn-${party.id}`}
                          onClick={() => openLedgerModal(party, 'increase_collect')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-emerald-800 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                          title="Add credit / increase To Collect balance"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          + To Collect
                        </button>

                        {/* Settle / Payment In or Out */}
                        {party.balance > 0 ? (
                          <button
                            type="button"
                            data-testid={`payment-in-btn-${party.id}`}
                            onClick={() =>
                              openLedgerModal(party, 'payment_in', String(Math.abs(party.balance)))
                            }
                            className="px-2.5 py-1.5 text-xs font-bold text-[#4C3CCE] border border-[#DCD6FE] bg-[#F3F1FF] hover:bg-[#E7E2FF] rounded-lg transition-colors"
                          >
                            Payment In
                          </button>
                        ) : party.balance < 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              openLedgerModal(party, 'payment_out', String(Math.abs(party.balance)))
                            }
                            className="px-2.5 py-1.5 text-xs font-bold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                          >
                            Payment Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openLedgerModal(party, 'increase_pay')}
                            className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 border border-[#E6E8F0] bg-white hover:border-red-300 hover:text-red-700 rounded-lg transition-colors"
                          >
                            + To Pay
                          </button>
                        )}

                        {onEditParty && (
                          <button
                            type="button"
                            onClick={() => openEditModal(party)}
                            aria-label={`Edit ${party.name}`}
                            className="p-1.5 text-slate-400 hover:text-[#5643E8] rounded-lg hover:bg-[#F3F1FF] transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteParty && (
                          <button
                            type="button"
                            onClick={() => onDeleteParty(party.id)}
                            aria-label={`Delete ${party.name}`}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Party Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#14152E]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-party-title"
        >
          <div className="bg-white border border-[#E6E8F0] rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl billora-modal-enter">
            <div className="px-5 py-4 border-b border-[#ECEEF5] flex items-center justify-between">
              <h2 id="add-party-title" className="text-base font-extrabold text-[#17182B]">
                {editingPartyId ? 'Edit Party Details' : 'Add New Party (Customer / Supplier)'}
              </h2>
              <button
                type="button"
                aria-label="Close add party modal"
                onClick={() => setAddOpen(false)}
                className="p-1.5 text-slate-500 hover:text-[#17182B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveParty} className="p-5 space-y-3.5">
              {error && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
              <div>
                <label htmlFor="party-name" className="block text-xs font-semibold text-slate-700 mb-1">
                  Party Name *
                </label>
                <input
                  id="party-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Desai Medical Distributors"
                  className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg focus:outline-none focus:border-[#5643E8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-type" className="block text-xs font-semibold text-slate-700 mb-1">
                    Party Type
                  </label>
                  <select
                    id="party-type"
                    value={type}
                    onChange={(e) => setType(e.target.value as PartyType)}
                    className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white"
                  >
                    <option value="customer">Customer (To Collect)</option>
                    <option value="supplier">Supplier (To Pay)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="party-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    id="party-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98..."
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-gstin" className="block text-xs font-semibold text-slate-700 mb-1">
                    GSTIN (Optional)
                  </label>
                  <input
                    id="party-gstin"
                    type="text"
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="24AABCS1429B1Z5"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#E6E8F0] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="party-bal" className="block text-xs font-semibold text-slate-700 mb-1">
                    {type === 'customer' ? 'Opening To Collect (₹)' : 'Opening To Pay (₹)'}
                  </label>
                  <input
                    id="party-bal"
                    type="number"
                    min={0}
                    step="0.01"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-[#E6E8F0] rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="party-state" className="block text-xs font-semibold text-slate-700 mb-1">
                    State / Place of Supply
                  </label>
                  <select
                    id="party-state"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="party-addr" className="block text-xs font-semibold text-slate-700 mb-1">
                    Billing Address
                  </label>
                  <input
                    id="party-addr"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E6E8F0] rounded-lg"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#ECEEF5]">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-party-submit-btn"
                  className="px-5 py-2 bg-[#5643E8] text-white text-sm font-bold rounded-xl hover:bg-[#4C3CCE]"
                >
                  {editingPartyId ? 'Update Party' : 'Save Party'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Khata Balance Update Modal (Increase To Collect / Payment In / Increase To Pay / Payment Out) */}
      {ledgerParty && (
        <div
          className="fixed inset-0 z-50 bg-[#14152E]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="record-payment-title"
          data-testid="khata-entry-modal"
        >
          <div className="bg-white border border-[#E6E8F0] rounded-2xl w-full max-w-md overflow-hidden shadow-2xl billora-modal-enter">
            <div className="px-5 py-4 bg-[#14152E] text-white flex items-center justify-between">
              <div>
                <h2 id="record-payment-title" className="text-sm font-extrabold">
                  Update Khata Balance — {ledgerParty.name}
                </h2>
                <p className="text-[11px] text-indigo-200 mt-0.5">
                  Current:{' '}
                  <span className="font-mono font-bold text-white">
                    {ledgerParty.balance > 0
                      ? `${formatINR(ledgerParty.balance)} To Collect`
                      : ledgerParty.balance < 0
                        ? `${formatINR(Math.abs(ledgerParty.balance))} To Pay`
                        : '₹0.00 Settled'}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close khata entry modal"
                onClick={() => setLedgerParty(null)}
                className="p-1 text-indigo-200 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRecordKhataEntry} className="p-5 space-y-4">
              {entryError && (
                <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {entryError}
                </p>
              )}

              {/* Clear 2x2 Action Selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="khata-mode-increase-collect"
                  onClick={() => setEntryMode('increase_collect')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    entryMode === 'increase_collect'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : 'border-[#E6E8F0] bg-white text-slate-700 hover:border-emerald-300'
                  }`}
                >
                  <p className="text-xs font-bold">+ Increase To Collect</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Add udhaar / due amount</p>
                </button>

                <button
                  type="button"
                  data-testid="khata-mode-payment-in"
                  onClick={() => setEntryMode('payment_in')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    entryMode === 'payment_in'
                      ? 'border-[#5643E8] bg-[#F3F1FF] text-[#4C3CCE]'
                      : 'border-[#E6E8F0] bg-white text-slate-700 hover:border-[#5643E8]'
                  }`}
                >
                  <p className="text-xs font-bold">- Payment Received</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Customer paid money in</p>
                </button>

                <button
                  type="button"
                  data-testid="khata-mode-increase-pay"
                  onClick={() => setEntryMode('increase_pay')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    entryMode === 'increase_pay'
                      ? 'border-red-500 bg-red-50 text-red-900'
                      : 'border-[#E6E8F0] bg-white text-slate-700 hover:border-red-300'
                  }`}
                >
                  <p className="text-xs font-bold">+ Increase To Pay</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">Add supplier purchase due</p>
                </button>

                <button
                  type="button"
                  data-testid="khata-mode-payment-out"
                  onClick={() => setEntryMode('payment_out')}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    entryMode === 'payment_out'
                      ? 'border-[#EF6820] bg-[#FFF4ED] text-[#B4460B]'
                      : 'border-[#E6E8F0] bg-white text-slate-700 hover:border-[#EF6820]'
                  }`}
                >
                  <p className="text-xs font-bold">- Payment Paid Out</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">You paid supplier</p>
                </button>
              </div>

              <div>
                <label htmlFor="voucher-amt" className="block text-xs font-semibold text-slate-700 mb-1">
                  Amount (₹) *
                </label>
                <input
                  id="voucher-amt"
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="Enter amount (e.g. 1500)"
                  className="w-full px-3 py-2.5 text-base font-mono font-bold border border-[#E6E8F0] rounded-xl focus:outline-none focus:border-[#5643E8]"
                />
              </div>

              {/* Live Updated Balance Preview */}
              <div className="rounded-xl bg-[#F8F9FD] border border-[#E6E8F0] px-4 py-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Updated Balance</span>
                <span
                  data-testid="khata-preview-balance"
                  className={`text-sm font-extrabold font-mono tabular-nums ${
                    previewNewBalance > 0
                      ? 'text-[#15803D]'
                      : previewNewBalance < 0
                        ? 'text-[#DC2626]'
                        : 'text-slate-600'
                  }`}
                >
                  {previewNewBalance > 0
                    ? `${formatINR(previewNewBalance)} To Collect`
                    : previewNewBalance < 0
                      ? `${formatINR(Math.abs(previewNewBalance))} To Pay`
                      : '₹0.00 Settled'}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEEF5]">
                <button
                  type="button"
                  onClick={() => setLedgerParty(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-khata-entry-btn"
                  className="px-5 py-2 bg-[#5643E8] text-white text-xs font-bold rounded-xl hover:bg-[#4C3CCE] transition-colors"
                >
                  Save Khata Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
