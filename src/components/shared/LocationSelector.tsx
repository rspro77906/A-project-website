import React, { useMemo, useState } from 'react';
import bdLocations from '../../data/bd-locations.json';
import { useStore } from '../../context/StoreContext.tsx';

export interface AreaNode {
  name: string;
  bn: string;
  type: 'upazila' | 'metro';
  typeBn: string;
}

export interface CityNode {
  name: string;
  bn: string;
  isMetro: boolean;
  defaultFee: number;
  estDays: string;
  areas: AreaNode[];
}

export interface RegionNode {
  name: string;
  bn: string;
  cities: CityNode[];
}

const DHAKA_NORTH_THANAS = new Set([
  'Gulshan', 'Banani', 'Uttara West', 'Uttara Model', 'Mirpur Model', 'Pallabi', 'Rupnagar',
  'Kafrul', 'Shah Ali', 'Darus Salam', 'Badda', 'Vatara', 'Khilkhet', 'Airport (Bimanbandar)',
  'Cantonment', 'Tejgaon Industrial Area', 'Tejgaon', 'Rampura', 'Bhashantek', 'Turag',
  'Dakkhinkhan', 'Uttarkhan', 'Adabor', 'Sher-e-Bangla Nagar',
]);

const DHAKA_SOUTH_THANAS = new Set([
  'Dhanmondi', 'Mohammadpur', 'Motijheel', 'New Market', 'Lalbagh', 'Chawkbazar',
  'Kamrangirchar', 'Jatrabari', 'Wari', 'Sutrapur', 'Gendaria', 'Shyampur', 'Demra',
  'Bangshal', 'Paltan Model', 'Shahbagh', 'Kalabagan', 'Hazaribagh', 'Khilgaon',
  'Mugda', 'Sabujbagh', 'Kadamtali', 'Kotwali', 'Ramna Model',
]);

const RAW_REGIONS = (bdLocations as { regions: RegionNode[] }).regions;

// Enhance regions with Daraz standard breakdown for Dhaka & Chattogram
const REGIONS: RegionNode[] = RAW_REGIONS.map((r) => {
  if (r.name !== 'Dhaka' && r.name !== 'Chattogram') return r;

  if (r.name === 'Dhaka') {
    const rawDhakaCity = r.cities.find((c) => c.name === 'Dhaka') || r.cities[0];
    const rawAreas = (rawDhakaCity?.areas || []).map((a) =>
      typeof a === 'string' ? { name: a, bn: a, type: 'upazila' as const, typeBn: 'উপজেলা' } : a
    );

    const northAreas = rawAreas.filter((a) => DHAKA_NORTH_THANAS.has(a.name));
    const southAreas = rawAreas.filter((a) => DHAKA_SOUTH_THANAS.has(a.name));
    const suburbAreas = rawAreas.filter((a) => a.type === 'upazila');

    const specializedCities: CityNode[] = [
      {
        name: 'Dhaka - North',
        bn: 'ঢাকা উত্তর (মেট্রো)',
        isMetro: true,
        defaultFee: 60,
        estDays: '1-2 Days',
        areas: northAreas.length > 0 ? northAreas : rawAreas.filter((a) => a.type === 'metro'),
      },
      {
        name: 'Dhaka - South',
        bn: 'ঢাকা দক্ষিণ (মেট্রো)',
        isMetro: true,
        defaultFee: 60,
        estDays: '1-2 Days',
        areas: southAreas.length > 0 ? southAreas : rawAreas.filter((a) => a.type === 'metro'),
      },
      {
        name: 'Dhaka - Suburbs',
        bn: 'ঢাকা শহরতলী (সাভার/কেরাণীগঞ্জ)',
        isMetro: false,
        defaultFee: 90,
        estDays: '2-3 Days',
        areas: suburbAreas.length > 0 ? suburbAreas : rawAreas,
      },
      {
        name: 'Dhaka',
        bn: 'ঢাকা (সমগ্র এলাকা)',
        isMetro: true,
        defaultFee: 60,
        estDays: '1-2 Days',
        areas: rawAreas,
      },
    ];

    const otherCities = r.cities.filter((c) => c.name !== 'Dhaka');
    return {
      ...r,
      cities: [...specializedCities, ...otherCities],
    };
  }

  if (r.name === 'Chattogram') {
    const rawCtgCity = r.cities.find((c) => c.name === 'Chattogram') || r.cities[0];
    const rawAreas = (rawCtgCity?.areas || []).map((a) =>
      typeof a === 'string' ? { name: a, bn: a, type: 'upazila' as const, typeBn: 'উপজেলা' } : a
    );
    const metroAreas = rawAreas.filter((a) => a.type === 'metro');
    const upazilaAreas = rawAreas.filter((a) => a.type === 'upazila');

    const specializedCities: CityNode[] = [
      {
        name: 'Chattogram City',
        bn: 'চট্টগ্রাম সিটি (মেট্রো)',
        isMetro: true,
        defaultFee: 120,
        estDays: '2-3 Days',
        areas: metroAreas.length > 0 ? metroAreas : rawAreas,
      },
      {
        name: 'Chattogram',
        bn: 'চট্টগ্রাম (জেলা ও উপজেলা)',
        isMetro: false,
        defaultFee: 120,
        estDays: '2-4 Days',
        areas: upazilaAreas.length > 0 ? upazilaAreas : rawAreas,
      },
    ];
    const otherCities = r.cities.filter((c) => c.name !== 'Chattogram');
    return {
      ...r,
      cities: [...specializedCities, ...otherCities],
    };
  }

  return r;
});

function normalizeAreas(raw: (AreaNode | string)[]): AreaNode[] {
  return raw.map((a) =>
    typeof a === 'string' ? { name: a, bn: a, type: 'upazila' as const, typeBn: 'উপজেলা' } : a
  );
}

export function resolveRegion(division: string): RegionNode {
  const q = (division || '').trim().toLowerCase();
  return (
    REGIONS.find((r) => r.name.toLowerCase() === q || r.bn === division.trim()) ||
    REGIONS[0]
  );
}

export function resolveCity(region: RegionNode, district: string): CityNode {
  const q = (district || '').trim().toLowerCase();
  if (region.name === 'Dhaka') {
    if (q.includes('north') || q.includes('উত্তর')) {
      return region.cities.find((c) => c.name === 'Dhaka - North') || region.cities[0];
    }
    if (q.includes('south') || q.includes('দক্ষিণ')) {
      return region.cities.find((c) => c.name === 'Dhaka - South') || region.cities[0];
    }
    if (q.includes('suburb') || q.includes('শহরতলী') || q.includes('savar') || q.includes('সাভার')) {
      return region.cities.find((c) => c.name === 'Dhaka - Suburbs') || region.cities[0];
    }
    if (q === 'dhaka' || q.includes('dhaka metro') || q === 'ঢাকা') {
      return region.cities.find((c) => c.name === 'Dhaka') || region.cities[0];
    }
  }
  return (
    region.cities.find(
      (c) =>
        c.name.toLowerCase() === q ||
        c.bn === district.trim() ||
        q.includes(c.name.toLowerCase()) ||
        c.name.toLowerCase().includes(q)
    ) || region.cities[0]
  );
}

export function getDeliveryEstimate(
  division: string,
  district: string,
  area?: string
): { fee: number; estDays: string } {
  const reg = resolveRegion(division);
  const city = resolveCity(reg, district);
  const dLower = (district || '').toLowerCase();
  const aLower = (area || '').toLowerCase();

  // Dhaka delivery fee matrix
  if (reg.name === 'Dhaka') {
    const isDhakaSuburb =
      dLower.includes('suburb') ||
      dLower.includes('গাজীপুর') ||
      dLower.includes('নারায়ণগঞ্জ') ||
      dLower.includes('gazipur') ||
      dLower.includes('narayanganj') ||
      ['savar', 'keraniganj', 'dhamrai', 'dohar', 'nawabganj', 'সাভার', 'কেরাণীগঞ্জ', 'ধামরাই'].some(
        (x) => aLower.includes(x) || dLower.includes(x)
      );

    if (isDhakaSuburb) {
      return { fee: 90, estDays: '2-3 Days' };
    }
    if (dLower.includes('dhaka') || dLower.includes('ঢাকা')) {
      return { fee: 60, estDays: '1-2 Days' };
    }
    return { fee: 100, estDays: '2-3 Days' };
  }

  // Outside Dhaka nationwide
  return { fee: city.defaultFee || 120, estDays: city.estDays || '2-4 Days' };
}

interface LocationSelectorProps {
  division: string;
  district: string;
  area: string;
  lang?: 'en' | 'bn';
  manualMode?: boolean;
  onChange: (next: { division: string; district: string; area: string; defaultFee: number; estDays: string }) => void;
  compact?: boolean;
}

export const LocationSelector: React.FC<LocationSelectorProps> = ({
  division,
  district,
  area,
  lang = 'en',
  manualMode,
  onChange,
  compact = false,
}) => {
  const { deliveryConfig } = useStore();
  const isManual = manualMode !== undefined ? manualMode : !deliveryConfig.structured_location_enabled;

  const [locationMode, setLocationMode] = useState<'all' | 'city' | 'rural'>('all');

  const activeRegion = resolveRegion(division);
  const activeCity = resolveCity(activeRegion, district);
  const allAreas = useMemo(() => normalizeAreas(activeCity?.areas || []), [activeCity]);

  const filteredAreas = useMemo(() => {
    if (locationMode === 'city') return allAreas.filter((a) => a.type === 'metro');
    if (locationMode === 'rural') return allAreas.filter((a) => a.type === 'upazila');
    return allAreas;
  }, [allAreas, locationMode]);

  const activeAreaObj =
    allAreas.find((a) => a.name.toLowerCase() === (area || '').toLowerCase() || a.bn === area) ||
    filteredAreas[0] ||
    allAreas[0];

  if (isManual) {
    return (
      <div className={compact ? 'space-y-2.5 text-xs' : 'grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs'}>
        <div>
          <label className="block text-[11px] font-semibold text-[#757575] mb-1">
            {lang === 'bn' ? 'বিভাগ / Division' : 'Division / Region'}
          </label>
          <input
            type="text"
            required
            value={division}
            onChange={(e) => {
              const est = getDeliveryEstimate(e.target.value, district, area);
              onChange({ division: e.target.value, district, area, defaultFee: est.fee, estDays: est.estDays });
            }}
            placeholder={lang === 'bn' ? 'যেমন: ঢাকা, চট্টগ্রাম...' : 'e.g. Dhaka, Chattogram'}
            className="w-full px-3 py-2 border border-[#eff0f5] rounded bg-white text-[#212121] focus:outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#757575] mb-1">
            {lang === 'bn' ? 'জেলা / District' : 'District / City'}
          </label>
          <input
            type="text"
            required
            value={district}
            onChange={(e) => {
              const est = getDeliveryEstimate(division, e.target.value, area);
              onChange({ division, district: e.target.value, area, defaultFee: est.fee, estDays: est.estDays });
            }}
            placeholder={lang === 'bn' ? 'যেমন: ঢাকা, কুমিল্লা...' : 'e.g. Dhaka, Cumilla'}
            className="w-full px-3 py-2 border border-[#eff0f5] rounded bg-white text-[#212121] focus:outline-none focus:border-[var(--brand-primary)]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#757575] mb-1">
            {lang === 'bn' ? 'থানা / উপজেলা / এলাকা' : 'Thana / Upazila / Area'}
          </label>
          <input
            type="text"
            required
            value={area}
            onChange={(e) => {
              const est = getDeliveryEstimate(division, district, e.target.value);
              onChange({ division, district, area: e.target.value, defaultFee: est.fee, estDays: est.estDays });
            }}
            placeholder={lang === 'bn' ? 'যেমন: গুলশান, সাভার...' : 'e.g. Gulshan, Savar'}
            className="w-full px-3 py-2 border border-[#eff0f5] rounded bg-white text-[#212121] focus:outline-none focus:border-[var(--brand-primary)]"
          />
        </div>
      </div>
    );
  }

  const handleRegionChange = (nextRegName: string) => {
    const nextReg = resolveRegion(nextRegName);
    const nextCity = nextReg.cities[0];
    const nextAreas = normalizeAreas(nextCity?.areas || []);
    const nextArea = nextAreas[0]?.name || '';
    const est = getDeliveryEstimate(nextReg.name, nextCity?.name || '', nextArea);
    onChange({
      division: nextReg.name,
      district: nextCity?.name || '',
      area: nextArea,
      defaultFee: est.fee,
      estDays: est.estDays,
    });
  };

  const handleCityChange = (nextCityName: string) => {
    const nextCity = resolveCity(activeRegion, nextCityName);
    const nextAreas = normalizeAreas(nextCity?.areas || []);
    const nextArea = nextAreas[0]?.name || '';
    const est = getDeliveryEstimate(activeRegion.name, nextCity?.name || '', nextArea);
    onChange({
      division: activeRegion.name,
      district: nextCity?.name || '',
      area: nextArea,
      defaultFee: est.fee,
      estDays: est.estDays,
    });
  };

  const handleAreaChange = (nextAreaName: string) => {
    const est = getDeliveryEstimate(activeRegion.name, activeCity?.name || '', nextAreaName);
    onChange({
      division: activeRegion.name,
      district: activeCity?.name || '',
      area: nextAreaName,
      defaultFee: est.fee,
      estDays: est.estDays,
    });
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Quick Urban vs Rural Filter Pills */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#f1f5f9]">
        <div className="text-[11px] font-bold text-[#334155]">
          {lang === 'bn' ? 'অঞ্চল ধরন (Area Type):' : 'Delivery Area Type:'}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLocationMode('all')}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
              locationMode === 'all'
                ? 'bg-[#0f172a] text-white shadow-xs'
                : 'bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            {lang === 'bn' ? 'সব এলাকা' : 'All Regions'}
          </button>
          <button
            type="button"
            onClick={() => setLocationMode('city')}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors flex items-center gap-1 ${
              locationMode === 'city'
                ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                : 'bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            <span>🏙️</span>
            <span>{lang === 'bn' ? 'শহর / মেট্রোপলিটন' : 'City / Metro'}</span>
          </button>
          <button
            type="button"
            onClick={() => setLocationMode('rural')}
            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors flex items-center gap-1 ${
              locationMode === 'rural'
                ? 'bg-[#00a650] text-white shadow-xs'
                : 'bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a]'
            }`}
          >
            <span>🌾</span>
            <span>{lang === 'bn' ? 'গ্রামাঞ্চল / উপজেলা' : 'Rural / Upazila'}</span>
          </button>
        </div>
      </div>

      {/* 3-Step Cascading Dropdowns: Division -> City/District -> Thana/Upazila */}
      <div className={compact ? 'space-y-2.5' : 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'}>
        <div>
          <label className="block text-[11px] font-bold text-[#475569] mb-1">
            {lang === 'bn' ? '১. বিভাগ (Division)' : '1. Division / Region'} <span className="text-[#e11d48]">*</span>
          </label>
          <select
            required
            value={activeRegion.name}
            onChange={(e) => handleRegionChange(e.target.value)}
            className="w-full px-3 py-2 border border-[#cbd5e1] rounded bg-white text-[#0f172a] font-medium focus:outline-none focus:border-[var(--brand-primary)] shadow-2xs"
          >
            {REGIONS.map((r) => (
              <option key={r.name} value={r.name}>
                {r.bn} ({r.name})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#475569] mb-1">
            {lang === 'bn' ? '২. জেলা / শহর (District / City)' : '2. District / City'} <span className="text-[#e11d48]">*</span>
          </label>
          <select
            required
            value={activeCity?.name || ''}
            onChange={(e) => handleCityChange(e.target.value)}
            className="w-full px-3 py-2 border border-[#cbd5e1] rounded bg-white text-[#0f172a] font-medium focus:outline-none focus:border-[var(--brand-primary)] shadow-2xs"
          >
            {activeRegion.cities.map((c) => (
              <option key={c.name} value={c.name}>
                {c.bn} ({c.name})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-[#475569] mb-1">
            {lang === 'bn' ? '৩. থানা / উপজেলা / এলাকা' : '3. Thana / Upazila / Area'} <span className="text-[#e11d48]">*</span>
          </label>
          <select
            required
            value={activeAreaObj?.name || ''}
            onChange={(e) => handleAreaChange(e.target.value)}
            className="w-full px-3 py-2 border border-[#cbd5e1] rounded bg-white text-[#0f172a] font-medium focus:outline-none focus:border-[var(--brand-primary)] shadow-2xs"
          >
            {(filteredAreas.length > 0 ? filteredAreas : allAreas).map((a) => (
              <option key={`${a.type}-${a.name}`} value={a.name}>
                {a.bn} ({a.name}) · {a.type === 'metro' ? (lang === 'bn' ? 'মেট্রো থানা' : 'Metro Thana') : (lang === 'bn' ? 'উপজেলা' : 'Upazila')}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
