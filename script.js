'use strict';

const $ = (id) => document.getElementById(id);

// 地號正規化：台灣地號 8 碼＝母號 4 碼＋子號 4 碼，各自靠右補零。
// 支援民眾慣用寫法：312-3、1-17、66-9、312（無子號）、03120003（已 8 碼）；
// 全形數字／全形連字號自動轉半形，空白忽略。格式錯誤直接丟錯，不靜默算錯。
function normalizeLandNumber(rawInput) {
  const cleaned = String(rawInput ?? '')
    .replace(/[０-９]/g, (ch) => String(ch.charCodeAt(0) - 0xFF10))
    .replace(/－/g, '-')
    .replace(/\s+/g, '');
  if (/^\d{8}$/.test(cleaned)) return cleaned;
  const match = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(cleaned);
  if (!match) {
    throw new Error('地號格式不正確，請輸入如 312-3 或 03120003');
  }
  const mother = match[1].padStart(4, '0');
  const sub = (match[2] ?? '0').padStart(4, '0');
  return mother + sub;
}

// 依《土地複丈費及建築改良物測量費收費標準》112 年版附表二、附表三。
// 金額一律讀 fee_standards.json；此處只定義案件結構與計費單位口徑。
const AREA_UNIT_NOTE = '面積單位換算：每建號每層每 50 平方公尺為 1 單位，不足 50 平方公尺以 1 單位計；樓房分層、區分所有分別計算後加總單位數再填入。';

const DETAIL_DEFS = {
  '建物第一次測量': {
    '282': {
      label: '依地籍測量實施規則第二百八十二條辦理',
      fields: [
        { id: 'building-count', label: '整棟數（建物位置圖測量費，以整棟為單位）', feeKey: '位置圖測量費', unit: '棟' },
        { id: 'floor-area-units', label: '建物平面圖測量面積單位數', feeKey: '建物平面圖測量費', unit: '單位', note: AREA_UNIT_NOTE },
      ],
    },
    '282-1': {
      label: '依地籍測量實施規則第二百八十二條之一辦理',
      fields: [
        { id: 'unit-count', label: '建號數（位置圖轉繪 200 元/建號＋平面圖轉繪 800 元/建號）', feeKeys: ['建物位置圖轉繪費', '建物平面圖轉繪費'], unit: '建號' },
      ],
      noSurveyData: true,
    },
    '282-2': {
      label: '依地籍測量實施規則第二百八十二條之二辦理',
      fields: [
        { id: 'unit-count', label: '建號數（建物測量成果圖核對費，以每建號為單位）', feeKey: '建物測量成果圖核對費', unit: '建號' },
      ],
      digitizeOption: true,
      noSurveyData: true,
    },
  },
  '建物複丈': {
    '建物合併': {
      feeTypes: {
        '複丈費': { feeKey: '建物合併複丈費', input: 'area-units', label: '合併前各建號面積單位數合計', note: AREA_UNIT_NOTE },
        '轉繪費': { feeKey: '建物合併轉繪費', input: 'unit-count', label: '合併前建號數' },
      },
    },
    '建物分割': {
      feeTypes: {
        '複丈費': { feeKey: '建物分割複丈費', input: 'area-units', label: '分割後各建號面積單位數合計', note: AREA_UNIT_NOTE },
        '轉繪費': { feeKey: '建物分割轉繪費', input: 'unit-count', label: '分割後建號數' },
      },
    },
    '建物部分滅失': {
      feeTypes: {
        '測量費': { feeKey: '建物部分滅失測量費', input: 'area-units', label: '滅失後存餘建物面積單位數', note: AREA_UNIT_NOTE },
        '轉繪費': { feeKey: '建物部分滅失轉繪費', input: 'unit-count', label: '建號數' },
      },
    },
    '建物基地號或建物門牌號勘查': { feeKey: '建物基地號門牌號勘查費', label: '建號數' },
    '建物或特別建物各棟次之全部滅失勘查': { feeKey: '全部滅失勘查費', label: '建號數' },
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

  // 行政區／地段／地號僅作案件識別，不參與費用計算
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
    .catch((error) => { console.error(error); showResult('行政區資料讀取錯誤，請重新整理頁面'); });

  const numberField = (id, label, min = 1) => {
    const wrapper = document.createElement('div');
    const labelEl = document.createElement('label');
    labelEl.htmlFor = id;
    labelEl.textContent = `${label}：`;
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', id, min: String(min), step: '1', required: true, inputMode: 'numeric' });
    wrapper.append(labelEl, input);
    return wrapper;
  };
  const noteEl = (text) => {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = text;
    return p;
  };
  const checkboxField = (id, label) => {
    const wrapper = document.createElement('label');
    wrapper.className = 'checkbox-row';
    const input = document.createElement('input');
    Object.assign(input, { type: 'checkbox', id });
    wrapper.append(input, document.createTextNode(label));
    return wrapper;
  };

  function renderDetailInputs() {
    dynamicInputs.replaceChildren();
    const def = DETAIL_DEFS[caseTypeSelect.value]?.[detailTypeSelect.value];
    if (!def) return;
    if (def.fields) {
      for (const field of def.fields) {
        dynamicInputs.append(numberField(field.id, field.label));
        if (field.note) dynamicInputs.append(noteEl(field.note));
      }
      if (def.digitizeOption) {
        dynamicInputs.append(checkboxField('no-electronic-file', '未能檢附電子檔（加繳平面圖及位置圖數值化作業費 600 元/建號）'));
      }
      if (def.noSurveyData) {
        dynamicInputs.append(checkboxField('no-survey-data', '未能檢附建物地籍測繪資料（加繳建物位置圖測量費 4,000 元/整棟）'));
        const countField = numberField('no-survey-building-count', '加繳位置圖測量之整棟數', 1);
        countField.style.display = 'none';
        dynamicInputs.append(countField);
        dynamicInputs.querySelector('#no-survey-data').addEventListener('change', (e) => {
          countField.style.display = e.target.checked ? 'block' : 'none';
          countField.querySelector('input').required = e.target.checked;
        });
      }
    } else if (def.feeTypes) {
      const wrapper = document.createElement('div');
      const labelEl = document.createElement('label');
      labelEl.htmlFor = 'fee-type';
      labelEl.textContent = '費用類型（複丈費與轉繪費二選一，以轉繪辦理者收轉繪費）：';
      const select = document.createElement('select');
      select.id = 'fee-type';
      select.required = true;
      fillOptions(select, Object.keys(def.feeTypes).map((t) => [t, t]), '請選擇');
      wrapper.append(labelEl, select);
      const amountSlot = document.createElement('div');
      dynamicInputs.append(wrapper, amountSlot);
      select.addEventListener('change', () => {
        amountSlot.replaceChildren();
        const ft = def.feeTypes[select.value];
        if (!ft) return;
        amountSlot.append(numberField(ft.input, ft.label));
        if (ft.note) amountSlot.append(noteEl(ft.note));
      });
    } else {
      dynamicInputs.append(numberField('unit-count', def.label));
    }
  }

  caseTypeSelect.addEventListener('change', () => {
    dynamicInputs.replaceChildren();
    const defs = DETAIL_DEFS[caseTypeSelect.value];
    if (!defs) {
      detailField.style.display = 'none';
      fillOptions(detailTypeSelect, [], '請選擇詳細項目');
      return;
    }
    fillOptions(detailTypeSelect, Object.entries(defs).map(([v, d]) => [v, d.label ?? v]), '請選擇詳細項目');
    detailField.style.display = 'block';
  });
  detailTypeSelect.addEventListener('change', renderDetailInputs);

  const readInt = (id, label, min = 1) => {
    const raw = $(id)?.value.trim() ?? '';
    const value = Number(raw);
    if (raw === '' || !Number.isInteger(value) || value < min) {
      throw new Error(`${label}必須是 ${min} 以上的整數`);
    }
    return value;
  };

  $('land-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    // 地號僅供識別：填了就正規化補齊 8 碼顯示，格式錯誤只提醒、不擋計算；空白照常計算
    const rawLandNumber = $('land-number').value.trim();
    let landNumberNote = '';
    if (rawLandNumber) {
      try {
        const normalized = normalizeLandNumber(rawLandNumber);
        $('land-number').value = normalized;
        landNumberNote = `地號：${normalized}${rawLandNumber !== normalized ? `（原輸入：${rawLandNumber}）` : ''}`;
      } catch {
        landNumberNote = '提醒：地號格式不正確，請輸入如 312-3 或 03120003（地號僅供識別，已照常計算）';
      }
    }
    const caseType = caseTypeSelect.value;
    const def = DETAIL_DEFS[caseType]?.[detailTypeSelect.value];
    if (!def) { showResult('請選擇案件類型與詳細項目'); return; }

    try {
      const fees = await fetchJson('./fee_standards.json');
      const feeStandard = fees.find((item) => item.案件類型 === caseType)?.費用明細;
      if (!feeStandard) throw new Error('費用資料錯誤：找不到案件類型');
      const feeOf = (key) => {
        const v = feeStandard[key];
        if (!Number.isFinite(v)) throw new Error(`費用資料缺少「${key}」`);
        return v;
      };
      const lines = landNumberNote ? [landNumberNote] : [];
      let totalFee = 0;
      const addLine = (name, qty, unit, unitFee) => {
        totalFee += qty * unitFee;
        lines.push(`${name}：${qty} ${unit} × ${unitFee} 元 = ${qty * unitFee} 元`);
      };

      if (def.fields) {
        for (const field of def.fields) {
          const qty = readInt(field.id, field.label);
          for (const key of field.feeKeys ?? [field.feeKey]) addLine(key, qty, field.unit, feeOf(key));
        }
        if (def.digitizeOption && $('no-electronic-file')?.checked) {
          addLine('數值化作業費（未能檢附電子檔加繳）', readInt('unit-count', '建號數'), '建號', feeOf('數值化作業費'));
        }
        if (def.noSurveyData && $('no-survey-data')?.checked) {
          addLine('建物位置圖測量費（未能檢附測繪資料加繳）', readInt('no-survey-building-count', '整棟數'), '棟', feeOf('位置圖測量費'));
        }
      } else if (def.feeTypes) {
        const feeType = $('fee-type')?.value;
        const ft = def.feeTypes[feeType];
        if (!ft) throw new Error('請選擇費用類型');
        const qty = readInt(ft.input, ft.label);
        addLine(`${detailTypeSelect.value}${feeType}`, qty, ft.input === 'area-units' ? '單位' : '建號', feeOf(ft.feeKey));
      } else {
        addLine(detailTypeSelect.value, readInt('unit-count', def.label), '建號', feeOf(def.feeKey));
      }
      lines.push(`總費用：${totalFee} 元`);
      showResult(lines.join('\n'));
    } catch (error) {
      console.error(error);
      showResult(`${landNumberNote ? `${landNumberNote}\n` : ''}${error.message || '費用資料讀取錯誤'}`);
    }
  });
});
