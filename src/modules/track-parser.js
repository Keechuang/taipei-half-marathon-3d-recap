(function (rootScope) {
  'use strict';

  const ACCEPT = '.tcx,.gpx';
  const EARTH_RADIUS_M = 6371000;
  const DEG_TO_RAD = Math.PI / 180;
  const DEFAULT_TZ_OFFSET = '+08:00';

  function haversine(lat1, lon1, lat2, lon2) {
    const dLat = (lat2 - lat1) * DEG_TO_RAD;
    const dLon = (lon2 - lon1) * DEG_TO_RAD;
    const sinLat = Math.sin(dLat / 2);
    const sinLon = Math.sin(dLon / 2);
    const a =
      sinLat * sinLat +
      Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * sinLon * sinLon;
    return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }

  function decodeEntities(str) {
    if (!str || str.indexOf('&') === -1) return str;
    return str.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, function (_, ent) {
      if (ent === 'amp') return '&';
      if (ent === 'lt') return '<';
      if (ent === 'gt') return '>';
      if (ent === 'quot') return '"';
      if (ent === 'apos') return "'";
      if (ent.charAt(0) === '#') {
        const code =
          ent.charAt(1) === 'x' || ent.charAt(1) === 'X'
            ? parseInt(ent.slice(2), 16)
            : parseInt(ent.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : _;
      }
      return _;
    });
  }

  function makeFallbackElement(tagName, attrs) {
    const colonIdx = tagName.indexOf(':');
    return {
      tagName: tagName,
      localName: colonIdx >= 0 ? tagName.slice(colonIdx + 1) : tagName,
      attributes: attrs,
      children: [],
      _textParts: [],
      get textContent() {
        if (this.children.length === 0) {
          return this._textParts.join('');
        }
        let out = this._textParts.join('');
        for (let i = 0; i < this.children.length; i++) {
          out += this.children[i].textContent;
        }
        return out;
      },
      getAttribute: function (attrName) {
        return Object.prototype.hasOwnProperty.call(this.attributes, attrName)
          ? this.attributes[attrName]
          : null;
      },
    };
  }

  function parseAttributes(attrStr) {
    const attrs = Object.create(null);
    if (!attrStr) return attrs;
    const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
      attrs[m[1]] = decodeEntities(m[2] !== undefined ? m[2] : m[3]);
    }
    return attrs;
  }

  function parseXMLFallback(xml, label) {
    const len = xml.length;
    let pos = 0;
    const stack = [];
    let root = null;

    while (pos < len) {
      const lt = xml.indexOf('<', pos);
      if (lt === -1) {
        const tail = xml.slice(pos);
        if (stack.length > 0) {
          stack[stack.length - 1]._textParts.push(decodeEntities(tail));
        } else if (tail.trim()) {
          throw new Error(label + ' 無法讀取 XML');
        }
        break;
      }

      if (lt > pos) {
        const text = xml.slice(pos, lt);
        if (stack.length > 0) {
          stack[stack.length - 1]._textParts.push(decodeEntities(text));
        } else if (text.trim()) {
          throw new Error(label + ' 無法讀取 XML');
        }
      }

      // Comment
      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4);
        if (end === -1) throw new Error(label + ' 無法讀取 XML');
        pos = end + 3;
        continue;
      }

      // CDATA
      if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9);
        if (end === -1) throw new Error(label + ' 無法讀取 XML');
        if (stack.length > 0) {
          stack[stack.length - 1]._textParts.push(xml.slice(lt + 9, end));
        }
        pos = end + 3;
        continue;
      }

      // Processing instruction <?xml ...?>
      if (xml.startsWith('<?', lt)) {
        const end = xml.indexOf('?>', lt + 2);
        if (end === -1) throw new Error(label + ' 無法讀取 XML');
        pos = end + 2;
        continue;
      }

      // DOCTYPE / declaration
      if (xml.startsWith('<!', lt)) {
        const end = xml.indexOf('>', lt + 2);
        if (end === -1) throw new Error(label + ' 無法讀取 XML');
        pos = end + 1;
        continue;
      }

      // Find closing '>' respecting quoted attribute values
      let gt = -1;
      let quote = '';
      for (let i = lt + 1; i < len; i++) {
        const ch = xml.charAt(i);
        if (quote) {
          if (ch === quote) quote = '';
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '>') {
          gt = i;
          break;
        } else if (ch === '<') {
          throw new Error(label + ' 無法讀取 XML');
        }
      }
      if (gt === -1) throw new Error(label + ' 無法讀取 XML');

      const rawTag = xml.slice(lt + 1, gt).trim();
      if (!rawTag) throw new Error(label + ' 無法讀取 XML');

      // Closing tag
      if (rawTag.charAt(0) === '/') {
        const closeName = rawTag.slice(1).trim();
        if (stack.length === 0 || stack[stack.length - 1].tagName !== closeName) {
          throw new Error(label + ' 無法讀取 XML');
        }
        stack.pop();
        pos = gt + 1;
        continue;
      }

      // Opening or self-closing tag
      const selfClosing = rawTag.charAt(rawTag.length - 1) === '/';
      const inner = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
      const spaceIdx = inner.search(/\s/);
      const tagName = spaceIdx === -1 ? inner : inner.slice(0, spaceIdx);
      const attrStr = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);
      if (!/^[A-Za-z_][\w:.-]*$/.test(tagName)) {
        throw new Error(label + ' 無法讀取 XML');
      }

      const el = makeFallbackElement(tagName, parseAttributes(attrStr));
      if (stack.length > 0) {
        stack[stack.length - 1].children.push(el);
      } else {
        if (root !== null) throw new Error(label + ' 無法讀取 XML');
        root = el;
      }

      if (!selfClosing) {
        stack.push(el);
      }
      pos = gt + 1;
    }

    if (stack.length !== 0 || root === null) {
      throw new Error(label + ' 無法讀取 XML');
    }
    return root;
  }

  function parseXML(xmlText, label) {
    if (typeof xmlText !== 'string' || !xmlText.trim()) {
      throw new Error(label + ' 無法讀取 XML');
    }
    const clean = xmlText.charCodeAt(0) === 0xfeff ? xmlText.slice(1) : xmlText;

    if (typeof globalThis.DOMParser === 'function') {
      const doc = new globalThis.DOMParser().parseFromString(clean, 'application/xml');
      const hasParserError =
        !doc ||
        !doc.documentElement ||
        (typeof doc.querySelector === 'function' && doc.querySelector('parsererror')) ||
        (typeof doc.getElementsByTagName === 'function' &&
          doc.getElementsByTagName('parsererror').length > 0) ||
        localNameOf(doc.documentElement).toLowerCase() === 'parsererror';
      if (hasParserError) {
        throw new Error(label + ' 無法讀取 XML');
      }
      return doc.documentElement;
    }

    return parseXMLFallback(clean, label);
  }

  function localNameOf(el) {
    if (!el) return '';
    if (el.localName) return el.localName;
    const tag = el.tagName || el.nodeName || '';
    const idx = tag.indexOf(':');
    return idx >= 0 ? tag.slice(idx + 1) : tag;
  }

  function childElements(el) {
    if (!el) return [];
    if (el.children && typeof el.children.length === 'number') {
      return el.children;
    }
    const out = [];
    const nodes = el.childNodes || [];
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].nodeType === 1) out.push(nodes[i]);
    }
    return out;
  }

  function findAllByLocalName(root, targetName, caseInsensitive) {
    const target = caseInsensitive ? targetName.toLowerCase() : targetName;
    const results = [];
    const stack = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      const name = localNameOf(node);
      if ((caseInsensitive ? name.toLowerCase() : name) === target) {
        results.push(node);
      }
      const kids = childElements(node);
      for (let i = kids.length - 1; i >= 0; i--) {
        stack.push(kids[i]);
      }
    }
    return results;
  }

  function findFirstChildByLocalName(el, targetName, caseInsensitive) {
    const target = caseInsensitive ? targetName.toLowerCase() : targetName;
    const kids = childElements(el);
    for (let i = 0; i < kids.length; i++) {
      const name = localNameOf(kids[i]);
      if ((caseInsensitive ? name.toLowerCase() : name) === target) {
        return kids[i];
      }
    }
    return null;
  }

  function findFirstDescendantByLocalNames(el, targetNamesLower) {
    const stack = [];
    const kids = childElements(el);
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push(kids[i]);
    }
    while (stack.length > 0) {
      const node = stack.pop();
      const lower = localNameOf(node).toLowerCase();
      if (targetNamesLower.indexOf(lower) !== -1) {
        return node;
      }
      const sub = childElements(node);
      for (let i = sub.length - 1; i >= 0; i--) {
        stack.push(sub[i]);
      }
    }
    return null;
  }

  function textOf(el) {
    return el && el.textContent != null ? el.textContent.trim() : '';
  }

  function parseNumber(raw) {
    if (raw == null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  function parseTimestamp(raw) {
    if (!raw) return { ms: NaN, missingTz: false };
    const trimmed = raw.trim();
    if (!trimmed) return { ms: NaN, missingTz: false };

    if (/(Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
      return { ms: Date.parse(trimmed), missingTz: false };
    }
    if (/[+-]\d{4}$/.test(trimmed)) {
      const normalized = trimmed.slice(0, -2) + ':' + trimmed.slice(-2);
      return { ms: Date.parse(normalized), missingTz: false };
    }
    // Missing timezone suffix: fallback to Asia/Taipei (+08:00)
    return { ms: Date.parse(trimmed + DEFAULT_TZ_OFFSET), missingTz: true };
  }

  function stripExtension(name) {
    return String(name || '').replace(/\.(tcx|gpx)$/i, '');
  }

  function makeRunnerId(index) {
    const idx = Number.isInteger(index) && index >= 0 ? index : 0;
    return idx < 26 ? String.fromCharCode(65 + idx) : String(idx + 1);
  }

  function fillMissingDistances(points) {
    let needsCompute = false;
    for (let i = 0; i < points.length; i++) {
      if (points[i][3] == null) {
        needsCompute = true;
        break;
      }
    }
    if (!needsCompute) return;

    let cumDist = 0;
    let prevLat = null;
    let prevLon = null;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (prevLat !== null && prevLon !== null) {
        cumDist += haversine(prevLat, prevLon, p[1], p[2]);
      }
      if (p[3] == null) {
        p[3] = Math.round(cumDist * 1000) / 1000;
      } else {
        cumDist = p[3];
      }
      prevLat = p[1];
      prevLon = p[2];
    }
  }

  function parseTCXRoot(root, name, index) {
    const label = name || 'TCX';
    const activities = findAllByLocalName(root, 'Activity', false);
    const trackpoints = [];

    if (activities.length > 0) {
      for (let i = 0; i < activities.length; i++) {
        const pts = findAllByLocalName(activities[i], 'Trackpoint', false);
        for (let j = 0; j < pts.length; j++) {
          trackpoints.push(pts[j]);
        }
      }
    } else {
      const rootName = localNameOf(root).toLowerCase();
      if (rootName !== 'trainingcenterdatabase') {
        throw new Error(label + ' 需含 TCX 活動資料');
      }
      const pts = findAllByLocalName(root, 'Trackpoint', false);
      for (let j = 0; j < pts.length; j++) {
        trackpoints.push(pts[j]);
      }
      if (trackpoints.length === 0) {
        throw new Error(label + ' 需含至少一筆 TCX 活動');
      }
    }

    const points = [];
    const samples = [];
    let missingTzCount = 0;

    for (let i = 0; i < trackpoints.length; i++) {
      const tp = trackpoints[i];
      const timeEl = findFirstChildByLocalName(tp, 'Time', false);
      const ts = parseTimestamp(textOf(timeEl));
      if (!Number.isFinite(ts.ms)) continue;
      if (ts.missingTz) missingTzCount++;

      const posEl = findFirstChildByLocalName(tp, 'Position', false);
      const latEl = posEl
        ? findFirstChildByLocalName(posEl, 'LatitudeDegrees', false)
        : findFirstChildByLocalName(tp, 'LatitudeDegrees', false);
      const lonEl = posEl
        ? findFirstChildByLocalName(posEl, 'LongitudeDegrees', false)
        : findFirstChildByLocalName(tp, 'LongitudeDegrees', false);

      const lat = parseNumber(textOf(latEl));
      const lon = parseNumber(textOf(lonEl));
      const dist = parseNumber(textOf(findFirstChildByLocalName(tp, 'DistanceMeters', false)));
      const alt = parseNumber(textOf(findFirstChildByLocalName(tp, 'AltitudeMeters', false)));

      const hrContainer = findFirstChildByLocalName(tp, 'HeartRateBpm', false);
      const hrValEl = hrContainer
        ? findFirstChildByLocalName(hrContainer, 'Value', false) || hrContainer
        : null;
      const hr = parseNumber(textOf(hrValEl));

      const sample = [ts.ms, lat, lon, dist, hr, alt];
      samples.push(sample);
      if (lat != null && lon != null && Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
        points.push(sample);
      }
    }

    if (!points.length) {
      throw new Error(label + ' 缺少帶時間的 GPS 定位');
    }

    points.sort(function (a, b) {
      return a[0] - b[0];
    });
    samples.sort(function (a, b) {
      return a[0] - b[0];
    });

    fillMissingDistances(points);

    const warnings = [];
    if (missingTzCount > 0) {
      warnings.push(
        label + ' 有 ' + missingTzCount + ' 筆時間缺少時區，已預設為台北時間 (+08:00)'
      );
    }

    return {
      name: stripExtension(name),
      id: makeRunnerId(index),
      points: points,
      samples: samples,
      format: 'tcx',
      warnings: warnings,
    };
  }

  function parseGPXRoot(root, name, index) {
    const label = name || 'GPX';
    const trkpts = findAllByLocalName(root, 'trkpt', true);
    const points = [];
    const samples = [];
    let missingTzCount = 0;

    for (let i = 0; i < trkpts.length; i++) {
      const pt = trkpts[i];
      const timeEl = findFirstChildByLocalName(pt, 'time', true);
      const ts = parseTimestamp(textOf(timeEl));
      if (!Number.isFinite(ts.ms)) continue;
      if (ts.missingTz) missingTzCount++;

      const lat = parseNumber(pt.getAttribute('lat'));
      const lon = parseNumber(pt.getAttribute('lon'));
      const alt = parseNumber(textOf(findFirstChildByLocalName(pt, 'ele', true)));

      const extEl = findFirstChildByLocalName(pt, 'extensions', true);
      const hrEl = findFirstDescendantByLocalNames(extEl || pt, ['hr', 'heartrate']);
      const hr = parseNumber(textOf(hrEl));

      const distEl = extEl ? findFirstDescendantByLocalNames(extEl, ['distance']) : null;
      const dist = parseNumber(textOf(distEl));

      const sample = [ts.ms, lat, lon, dist, hr, alt];
      samples.push(sample);
      if (lat != null && lon != null && Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
        points.push(sample);
      }
    }

    if (!points.length) {
      throw new Error(label + ' 缺少帶時間的 GPS 定位');
    }

    points.sort(function (a, b) {
      return a[0] - b[0];
    });
    samples.sort(function (a, b) {
      return a[0] - b[0];
    });

    fillMissingDistances(points);

    const warnings = [];
    if (missingTzCount > 0) {
      warnings.push(
        label + ' 有 ' + missingTzCount + ' 筆時間缺少時區，已預設為台北時間 (+08:00)'
      );
    }

    return {
      name: stripExtension(name),
      id: makeRunnerId(index),
      points: points,
      samples: samples,
      format: 'gpx',
      warnings: warnings,
    };
  }

  function parseTCX(xmlText, name, index) {
    const label = name || 'TCX';
    const root = parseXML(xmlText, label);
    return parseTCXRoot(root, name || '', index);
  }

  function parseGPX(xmlText, name, index) {
    const label = name || 'GPX';
    const root = parseXML(xmlText, label);
    return parseGPXRoot(root, name || '', index);
  }

  function parseFile(xmlText, name, index) {
    const fileName = name || '';
    const label = fileName || '軌跡檔';
    const root = parseXML(xmlText, label);
    const rootName = localNameOf(root).toLowerCase();

    if (rootName === 'gpx') {
      return parseGPXRoot(root, fileName, index);
    }
    if (rootName === 'trainingcenterdatabase') {
      return parseTCXRoot(root, fileName, index);
    }
    if (/\.gpx$/i.test(fileName)) {
      return parseGPXRoot(root, fileName, index);
    }
    if (/\.tcx$/i.test(fileName)) {
      return parseTCXRoot(root, fileName, index);
    }
    throw new Error(label + ' 不支援的軌跡格式（僅支援 .tcx 與 .gpx）');
  }

  const api = {
    parseFile: parseFile,
    parseTCX: parseTCX,
    parseGPX: parseGPX,
    haversine: haversine,
    ACCEPT: ACCEPT,
  };

  rootScope.TrackParser = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
