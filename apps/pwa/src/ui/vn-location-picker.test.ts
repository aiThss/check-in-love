// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VN_PROVINCES,
  findVnProvinceByLocation,
  searchVnLocations,
} from '../data/vn-locations';
import { createVnLocationPicker } from './vn-location-picker';

describe('Vietnam location directory & picker', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('contains all 63 provinces/municipalities and full districts across Vietnam', () => {
    expect(VN_PROVINCES).toHaveLength(63);
    const totalDistricts = VN_PROVINCES.reduce((sum, p) => sum + p.districts.length, 0);
    expect(totalDistricts).toBeGreaterThanOrEqual(690);

    const hanoi = VN_PROVINCES.find((p) => p.name === 'Hà Nội');
    const hcm = VN_PROVINCES.find((p) => p.name === 'TP. Hồ Chí Minh');
    const lamDong = VN_PROVINCES.find((p) => p.name === 'Lâm Đồng');
    const anGiang = VN_PROVINCES.find((p) => p.name === 'An Giang');

    expect(hanoi?.districts).toContain('Quận Cầu Giấy');
    expect(hcm?.districts).toContain('Quận Bình Thạnh');
    expect(lamDong?.districts).toContain('Thành phố Đà Lạt');
    expect(anGiang?.districts).toContain('Thành phố Long Xuyên');
  });

  it('supports accent-insensitive search for provinces, districts, and common aliases', () => {
    const cauGiay = searchVnLocations('cau giay');
    expect(cauGiay[0]?.label).toBe('Quận Cầu Giấy, Hà Nội');

    const binhThanh = searchVnLocations('binh thanh hcm');
    expect(binhThanh[0]?.label).toBe('Quận Bình Thạnh, TP. Hồ Chí Minh');

    const longXuyen = searchVnLocations('long xuyen');
    expect(longXuyen[0]?.label).toBe('Thành phố Long Xuyên, An Giang');

    const hcmByAlias = searchVnLocations('sai gon');
    expect(hcmByAlias.some((item) => item.provinceName === 'TP. Hồ Chí Minh')).toBe(true);
    expect(findVnProvinceByLocation('Quận 1, TP. Hồ Chí Minh')?.name).toBe('TP. Hồ Chí Minh');
  });

  it('anchors dropdown directly under the location button bar and supports 2-level selection', () => {
    const onOpenChange = vi.fn();
    const onChange = vi.fn();
    const gpsBtn = document.createElement('button');
    gpsBtn.type = 'button';
    gpsBtn.textContent = 'GPS';

    const picker = createVnLocationPicker({
      trailingElement: gpsBtn,
      onOpenChange,
      onChange,
    });
    document.body.appendChild(picker.element);

    const bar = picker.element.querySelector<HTMLElement>('.p-loc-bar')!;
    const dropdown = picker.element.querySelector<HTMLElement>('.p-loc-dropdown')!;
    const trigger = picker.element.querySelector<HTMLButtonElement>('#profile-location-trigger')!;

    // Dropdown must be the direct sibling right below the button bar inside .p-loc-picker
    expect(bar.nextElementSibling).toBe(dropdown);
    expect(dropdown.hidden).toBe(true);

    // Open dropdown -> shows all 63 provinces
    trigger.click();
    expect(dropdown.hidden).toBe(false);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    const provinceOptions = dropdown.querySelectorAll<HTMLButtonElement>('.p-loc-option');
    expect(provinceOptions.length).toBe(63);

    // Drill down into Hà Nội -> shows "Toàn bộ Hà Nội" + 30 districts
    const hanoiBtn = Array.from(provinceOptions).find((btn) =>
      btn.querySelector('.p-loc-option__title')?.textContent === 'Hà Nội',
    )!;
    hanoiBtn.click();
    const districtOptions = dropdown.querySelectorAll<HTMLButtonElement>('.p-loc-option');
    expect(districtOptions.length).toBe(31);

    // Select Quận Cầu Giấy -> updates trigger label, stores coords, and closes dropdown
    const cauGiayBtn = Array.from(districtOptions).find((btn) =>
      btn.querySelector('.p-loc-option__title')?.textContent === 'Quận Cầu Giấy',
    )!;
    cauGiayBtn.click();

    expect(dropdown.hidden).toBe(true);
    expect(picker.getValue().name).toBe('Quận Cầu Giấy, Hà Nội');
    expect(picker.getValue().lat).toBeCloseTo(21.0285, 3);
    expect(trigger.textContent).toContain('Quận Cầu Giấy, Hà Nội');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ name: 'Quận Cầu Giấy, Hà Nội' }));

    // Search inside dropdown and close on Escape
    trigger.click();
    const searchInput = dropdown.querySelector<HTMLInputElement>('#profile-location-input')!;
    searchInput.value = 'nha trang';
    searchInput.dispatchEvent(new Event('input'));
    const searchResults = dropdown.querySelectorAll<HTMLButtonElement>('.p-loc-option');
    expect(Array.from(searchResults).some((b) => b.textContent?.includes('Thành phố Nha Trang, Khánh Hòa'))).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(dropdown.hidden).toBe(true);

    picker.destroy();
  });
});
