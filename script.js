'use strict';

const $ = (id) => document.getElementById(id);

// 詳細項目定義：欄位與費用對照集中管理，金額一律讀 fee_standards.json，不寫死
const DETAIL_DEFS = {
  '建物第一次測量': {
    '282': {
      label: '依地籍測量實施規則第二百八十二條辦理',
      fields: [
        { id: 'pos-map-units', label: '建物位置圖測繪（單位）', feeKey: '位置圖測量費' },
        { id: 'floor-map-units', label: '建物平面圖測繪（單位）', feeKey: '建物平面圖測量費' },
      ],
    },
    '282-1': {
      label: '依地籍測量實施規則第二百八十二條之一辦理',
      fields: [
        { id: 'pos-transfer-units', label: '建物位置圖轉繪（單位）', feeKey: '建物位置圖轉繪費' },
        { id: 'plan-transfer-units', label: '建物平面圖轉繪（單位）', feeKey: '建物平面圖轉繪費' },
      ],
    },
    '282-2': {
      label: '依地籍測量實施規則第二百八十二條之二辦理',
      fields: [
        { id: 'check-units', label: '建物測量成果圖核對（單位）', feeKey: '建物測量成果圖校對費' },
        { id: 'digitize-units', label: '建物平面圖及位置圖數值化作業（單位）', feeKey: '數值化作業費' },
      ],
    },
  },
  '建物複丈': {
    '建物合併': { feeKeys: { '複丈費': '建物合併複丈費', '轉繪費': '建物合併轉繪費' } },
    '建物分割': { feeKeys: { '複丈費': '建物分割複丈費', '轉繪費': '建物分割轉繪費' } },
    '建物部分滅失': { feeKeys: { '複丈費': '建物部分滅失測量費', '轉繪費': '建物部分滅失轉繪費' } },
    '建物基地號或建物門牌號勘查': { feeKeys: { '勘查費': '建物基地號門牌號及全部滅失勘查費' } },
    '建物或特別建物各棟次之全部滅失勘查': { feeKeys: { '勘查費': '建物基地號門牌號及全部滅失勘查費' } },
  },
};

const jsonCache = new Map();
async function fetchJson(url) {
  if (!jsonCache.has(url)) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}：${url}`);
    jsonCache.set(url, await response.json());
  }
  return jsonCache.get(url);
}

document.addEventListener('DOMContentLoaded', () => {
  const districtSelect = $('district');
  const sectionSelect = $('section');
  const caseTypeSelect = $('case-type');
  const detailTypeSelect = $('detail-type');
  const detailField = $('detail-field');
  const dynamicInputs = $('dynamic-inputs');
  const resultBox = $('result');
  const resultText = $('result-text');

  const showResult = (message) => {
    resultText.textContent = message;
    resultBox.style.display = 'block';
  };

  const fillOptions = (select, entries, placeholder) => {
    select.replaceChildren(new Option(placeholder, ''));
    for (const [value, label] of entries) select.add(new Option(label, value));
  };

  // 行政區／地段僅作案件識別顯示，不參與費用計算
  fetchJson('./district_data.json')
    .then((data) => {
      fillOptions(districtSelect, Object.keys(data).map((d) => [d, d]), '請選擇行政區');
      districtSelect.addEventListener('change', () => {
        const sections = data[districtSelect.value];
        if (sections) {
          fillOptions(sectionSelect, sections.map((s) => [s, s]), '請選擇地段');
          sectionSelect.disabled = false;
        } else {
          fillOptions(sectionSelect, [], '請先選擇行政區');
          sectionSelect.disabled = true;
        }
      });
    })
    .catch((error) => {
      console.error(error);
      showResult('行政區資料讀取錯誤，請重新整理頁面');
    });

  caseTypeSelect.addEventListener('change', () => {
    dynamicInputs.replaceChildren();
    const defs = DETAIL_DEFS[caseTypeSelect.value];
    if (!defs) {
      detailField.style.display = 'none';
      fillOptions(detailTypeSelect, [], '請選擇詳細項目');
      return;
    }
    fillOptions(
      detailTypeSelect,
      Object.entries(defs).map(([value, def]) => [value, def.label ?? value]),
      '請選擇詳細項目',
    );
    detailField.style.display = 'block';
  });

  const numberField = (id, label, min) => {
    const wrapper = document.createElement('div');
    const labelEl = document.createElement('label');
    labelEl.htmlFor = id;
    labelEl.textContent = `${label}：`;
    const input = document.createElement('input');
    input.type = 'number';
    input.id = id;
    input.min = String(min);
    input.step = '1';
    input.required = true;
    wrapper.append(labelEl, input);
    return wrapper;
  };

  detailTypeSelect.addEventListener('change', () => {
    dynamicInputs.replaceChildren();
    const def = DETAIL_DEFS[caseTypeSelect.value]?.[detailTypeSelect.value];
    if (!def) return;
    if (def.fields) {
      // 每單位以每建號每層 50 平方公尺為準，不足 50 以 50 計（見 fee_standards.json 備註）
      const note = document.createElement('p');
      note.textContent = '單位換算：每建號每層 50 平方公尺為 1 單位，不足 50 平方公尺以 1 單位計。';
      dynamicInputs.append(note, ...def.fields.map((f) => numberField(f.id, f.label, 0)));
    } else {
      const feeTypes = Object.keys(def.feeKeys);
      if (feeTypes.length > 1) {
        const wrapper = document.createElement('div');
        const labelEl = document.createElement('label');
        labelEl.htmlFor = 'fee-type';
        labelEl.textContent = '費用類型：';
        const select = document.createElement('select');
        select.id = 'fee-type';
        select.required = true;
        fillOptions(select, feeTypes.map((t) => [t, t]), '請選擇');
        wrapper.append(labelEl, select);
        dynamicInputs.append(wrapper);
      }
      dynamicInputs.append(numberField('building-numbers', '棟數', 1));
    }
  });

  const readInt = (id, label, min) => {
    const raw = $(id)?.value.trim() ?? '';
    const value = Number(raw);
    if (raw === '' || !Number.isInteger(value) || value < min) {
      throw new Error(`${label}必須是 ${min} 以上的整數`);
    }
    return value;
  };

  $('land-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const landNumber = $('land-number').value.trim();
    if (!/^\d{8}$/.test(landNumber)) {
      showResult('地號需為 8 位數字格式，例如 02440000');
      return;
    }
    const caseType = caseTypeSelect.value;
    const detailType = detailTypeSelect.value;
    const def = DETAIL_DEFS[caseType]?.[detailType];
    if (!def) {
      showResult('請選擇案件類型與詳細項目');
      return;
    }

    try {
      const fees = await fetchJson('./fee_standards.json');
      const feeStandard = fees.find((item) => item.案件類型 === caseType)?.費用明細;
      if (!feeStandard) throw new Error('費用資料錯誤：找不到案件類型');

      let totalFee = 0;
      if (def.fields) {
        for (const field of def.fields) {
          const unitFee = feeStandard[field.feeKey];
          if (!Number.isFinite(unitFee)) throw new Error(`費用資料缺少「${field.feeKey}」`);
          totalFee += unitFee * readInt(field.id, field.label, 0);
        }
      } else {
        const feeType = $('fee-type')?.value ?? Object.keys(def.feeKeys)[0];
        const feeKey = def.feeKeys[feeType];
        const unitFee = feeStandard[feeKey];
        if (!Number.isFinite(unitFee)) throw new Error(`費用資料缺少「${feeKey}」`);
        totalFee = unitFee * readInt('building-numbers', '棟數', 1);
      }
      showResult(`總費用為：${totalFee} 元`);
    } catch (error) {
      console.error(error);
      showResult(error.message || '費用資料讀取錯誤');
    }
  });
});
