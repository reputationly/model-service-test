var __create = Object.create;
var __getProtoOf = Object.getPrototypeOf;
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
function __accessProp(key) {
  return this[key];
}
var __toESMCache_node;
var __toESMCache_esm;
var __toESM = (mod, isNodeMode, target) => {
  var canCache = mod != null && typeof mod === "object";
  if (canCache) {
    var cache = isNodeMode ? __toESMCache_node ??= new WeakMap : __toESMCache_esm ??= new WeakMap;
    var cached = cache.get(mod);
    if (cached)
      return cached;
  }
  target = mod != null ? __create(__getProtoOf(mod)) : {};
  const to = isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target;
  for (let key of __getOwnPropNames(mod))
    if (!__hasOwnProp.call(to, key))
      __defProp(to, key, {
        get: __accessProp.bind(mod, key),
        enumerable: true
      });
  if (canCache)
    cache.set(mod, to);
  return to;
};
var __commonJS = (cb, mod) => () => (mod || cb((mod = { exports: {} }).exports, mod), mod.exports);

// node_modules/ipaddr.js/lib/ipaddr.js
var require_ipaddr = __commonJS((exports, module) => {
  (function(root) {
    const ipv4Part = "(0?\\d+|0x[a-f0-9]+)";
    const ipv4Regexes = {
      fourOctet: new RegExp(`^${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}$`, "i"),
      threeOctet: new RegExp(`^${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}$`, "i"),
      twoOctet: new RegExp(`^${ipv4Part}\\.${ipv4Part}$`, "i"),
      longValue: new RegExp(`^${ipv4Part}$`, "i")
    };
    const octalRegex = new RegExp(`^0[0-7]+$`, "i");
    const hexRegex = new RegExp(`^0x[a-f0-9]+$`, "i");
    const zoneIndex = "%[0-9a-z]{1,}";
    const ipv6Part = "(?:[0-9a-f]+::?)+";
    const ipv6Regexes = {
      zoneIndex: new RegExp(zoneIndex, "i"),
      native: new RegExp(`^(::)?(${ipv6Part})?([0-9a-f]+)?(::)?(${zoneIndex})?$`, "i"),
      deprecatedTransitional: new RegExp(`^(?:::)(${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}(${zoneIndex})?)$`, "i"),
      transitional: new RegExp(`^((?:${ipv6Part})|(?:::)(?:${ipv6Part})?)${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}\\.${ipv4Part}(${zoneIndex})?$`, "i")
    };
    function expandIPv6(string, parts) {
      if (string.indexOf("::") !== string.lastIndexOf("::")) {
        return null;
      }
      let colonCount = 0;
      let lastColon = -1;
      let zoneId = (string.match(ipv6Regexes.zoneIndex) || [])[0];
      let replacement, replacementCount;
      if (zoneId) {
        zoneId = zoneId.substring(1);
        string = string.replace(/%.+$/, "");
      }
      while ((lastColon = string.indexOf(":", lastColon + 1)) >= 0) {
        colonCount++;
      }
      if (string.substr(0, 2) === "::") {
        colonCount--;
      }
      if (string.substr(-2, 2) === "::") {
        colonCount--;
      }
      if (colonCount >= parts) {
        return null;
      }
      replacementCount = parts - colonCount;
      replacement = ":";
      while (replacementCount--) {
        replacement += "0:";
      }
      string = string.replace("::", replacement);
      if (string[0] === ":") {
        string = string.slice(1);
      }
      if (string[string.length - 1] === ":") {
        string = string.slice(0, -1);
      }
      parts = function() {
        const ref = string.split(":");
        const results = [];
        for (let i = 0;i < ref.length; i++) {
          results.push(ref[i].length > 4 ? NaN : parseInt(ref[i], 16));
        }
        return results;
      }();
      return {
        parts,
        zoneId
      };
    }
    function matchCIDR(first, second, partSize, cidrBits) {
      if (first.length !== second.length) {
        throw new Error("ipaddr: cannot match CIDR for objects with different lengths");
      }
      let part = 0;
      let shift;
      while (cidrBits > 0) {
        shift = partSize - cidrBits;
        if (shift < 0) {
          shift = 0;
        }
        if (first[part] >> shift !== second[part] >> shift) {
          return false;
        }
        cidrBits -= partSize;
        part += 1;
      }
      return true;
    }
    function parseIntAuto(string) {
      if (hexRegex.test(string)) {
        return parseInt(string, 16);
      }
      if (string[0] === "0" && !isNaN(parseInt(string[1], 10))) {
        if (octalRegex.test(string)) {
          return parseInt(string, 8);
        }
        throw new Error(`ipaddr: cannot parse ${string} as octal`);
      }
      return parseInt(string, 10);
    }
    function padPart(part, length) {
      while (part.length < length) {
        part = `0${part}`;
      }
      return part;
    }
    const ipaddr = {};
    ipaddr.IPv4 = function() {
      function IPv4(octets) {
        if (octets.length !== 4) {
          throw new Error("ipaddr: ipv4 octet count should be 4");
        }
        let i, octet;
        for (i = 0;i < octets.length; i++) {
          octet = octets[i];
          if (!(0 <= octet && octet <= 255)) {
            throw new Error("ipaddr: ipv4 octet should fit in 8 bits");
          }
        }
        this.octets = octets;
      }
      IPv4.prototype.SpecialRanges = {
        unspecified: [[new IPv4([0, 0, 0, 0]), 8]],
        broadcast: [[new IPv4([255, 255, 255, 255]), 32]],
        multicast: [[new IPv4([224, 0, 0, 0]), 4]],
        linkLocal: [[new IPv4([169, 254, 0, 0]), 16]],
        loopback: [[new IPv4([127, 0, 0, 0]), 8]],
        carrierGradeNat: [[new IPv4([100, 64, 0, 0]), 10]],
        private: [
          [new IPv4([10, 0, 0, 0]), 8],
          [new IPv4([172, 16, 0, 0]), 12],
          [new IPv4([192, 168, 0, 0]), 16]
        ],
        reserved: [
          [new IPv4([192, 0, 0, 0]), 24],
          [new IPv4([192, 0, 2, 0]), 24],
          [new IPv4([192, 88, 99, 0]), 24],
          [new IPv4([198, 18, 0, 0]), 15],
          [new IPv4([198, 51, 100, 0]), 24],
          [new IPv4([203, 0, 113, 0]), 24],
          [new IPv4([240, 0, 0, 0]), 4]
        ],
        as112: [
          [new IPv4([192, 175, 48, 0]), 24],
          [new IPv4([192, 31, 196, 0]), 24]
        ],
        amt: [
          [new IPv4([192, 52, 193, 0]), 24]
        ]
      };
      IPv4.prototype.kind = function() {
        return "ipv4";
      };
      IPv4.prototype.match = function(other, cidrRange) {
        let ref;
        if (cidrRange === undefined) {
          ref = other;
          other = ref[0];
          cidrRange = ref[1];
        }
        if (other.kind() !== "ipv4") {
          throw new Error("ipaddr: cannot match ipv4 address with non-ipv4 one");
        }
        return matchCIDR(this.octets, other.octets, 8, cidrRange);
      };
      IPv4.prototype.prefixLengthFromSubnetMask = function() {
        let cidr = 0;
        let stop = false;
        const zerotable = {
          0: 8,
          128: 7,
          192: 6,
          224: 5,
          240: 4,
          248: 3,
          252: 2,
          254: 1,
          255: 0
        };
        let i, octet, zeros;
        for (i = 3;i >= 0; i -= 1) {
          octet = this.octets[i];
          if (octet in zerotable) {
            zeros = zerotable[octet];
            if (stop && zeros !== 0) {
              return null;
            }
            if (zeros !== 8) {
              stop = true;
            }
            cidr += zeros;
          } else {
            return null;
          }
        }
        return 32 - cidr;
      };
      IPv4.prototype.range = function() {
        return ipaddr.subnetMatch(this, this.SpecialRanges);
      };
      IPv4.prototype.toByteArray = function() {
        return this.octets.slice(0);
      };
      IPv4.prototype.toIPv4MappedAddress = function() {
        return ipaddr.IPv6.parse(`::ffff:${this.toString()}`);
      };
      IPv4.prototype.toNormalizedString = function() {
        return this.toString();
      };
      IPv4.prototype.toString = function() {
        return this.octets.join(".");
      };
      return IPv4;
    }();
    ipaddr.IPv4.broadcastAddressFromCIDR = function(string) {
      try {
        const cidr = this.parseCIDR(string);
        const ipInterfaceOctets = cidr[0].toByteArray();
        const subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
        const octets = [];
        let i = 0;
        while (i < 4) {
          octets.push(parseInt(ipInterfaceOctets[i], 10) | parseInt(subnetMaskOctets[i], 10) ^ 255);
          i++;
        }
        return new this(octets);
      } catch (e) {
        throw new Error("ipaddr: the address does not have IPv4 CIDR format", { cause: e });
      }
    };
    ipaddr.IPv4.isIPv4 = function(string) {
      return this.parser(string) !== null;
    };
    ipaddr.IPv4.isValid = function(string) {
      try {
        new this(this.parser(string));
        return true;
      } catch {
        return false;
      }
    };
    ipaddr.IPv4.isValidCIDR = function(string) {
      try {
        this.parseCIDR(string);
        return true;
      } catch {
        return false;
      }
    };
    ipaddr.IPv4.isValidFourPartDecimal = function(string) {
      if (ipaddr.IPv4.isValid(string) && string.match(/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){3}$/)) {
        return true;
      } else {
        return false;
      }
    };
    ipaddr.IPv4.isValidCIDRFourPartDecimal = function(string) {
      const match = string.match(/^(.+)\/(\d+)$/);
      if (!ipaddr.IPv4.isValidCIDR(string) || !match) {
        return false;
      }
      return ipaddr.IPv4.isValidFourPartDecimal(match[1]);
    };
    ipaddr.IPv4.networkAddressFromCIDR = function(string) {
      let cidr, i, ipInterfaceOctets, octets, subnetMaskOctets;
      try {
        cidr = this.parseCIDR(string);
        ipInterfaceOctets = cidr[0].toByteArray();
        subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
        octets = [];
        i = 0;
        while (i < 4) {
          octets.push(parseInt(ipInterfaceOctets[i], 10) & parseInt(subnetMaskOctets[i], 10));
          i++;
        }
        return new this(octets);
      } catch (e) {
        throw new Error("ipaddr: the address does not have IPv4 CIDR format", { cause: e });
      }
    };
    ipaddr.IPv4.parse = function(string) {
      const parts = this.parser(string);
      if (parts === null) {
        throw new Error("ipaddr: string is not formatted like an IPv4 Address");
      }
      return new this(parts);
    };
    ipaddr.IPv4.parseCIDR = function(string) {
      let match;
      if (match = string.match(/^(.+)\/(\d+)$/)) {
        const maskLength = parseInt(match[2]);
        if (maskLength >= 0 && maskLength <= 32) {
          const parsed = [this.parse(match[1]), maskLength];
          Object.defineProperty(parsed, "toString", {
            value: function() {
              return this.join("/");
            }
          });
          return parsed;
        }
      }
      throw new Error("ipaddr: string is not formatted like an IPv4 CIDR range");
    };
    ipaddr.IPv4.parser = function(string) {
      let match, part, value;
      if (match = string.match(ipv4Regexes.fourOctet)) {
        return function() {
          const ref = match.slice(1, 6);
          const results = [];
          for (let i = 0;i < ref.length; i++) {
            part = ref[i];
            results.push(parseIntAuto(part));
          }
          return results;
        }();
      } else if (match = string.match(ipv4Regexes.longValue)) {
        value = parseIntAuto(match[1]);
        if (value > 4294967295 || value < 0) {
          throw new Error("ipaddr: address outside defined range");
        }
        return function() {
          const results = [];
          let shift;
          for (shift = 0;shift <= 24; shift += 8) {
            results.push(value >> shift & 255);
          }
          return results;
        }().reverse();
      } else if (match = string.match(ipv4Regexes.twoOctet)) {
        return function() {
          const ref = match.slice(1, 4);
          const results = [];
          value = parseIntAuto(ref[1]);
          if (value > 16777215 || value < 0) {
            throw new Error("ipaddr: address outside defined range");
          }
          results.push(parseIntAuto(ref[0]));
          results.push(value >> 16 & 255);
          results.push(value >> 8 & 255);
          results.push(value & 255);
          return results;
        }();
      } else if (match = string.match(ipv4Regexes.threeOctet)) {
        return function() {
          const ref = match.slice(1, 5);
          const results = [];
          value = parseIntAuto(ref[2]);
          if (value > 65535 || value < 0) {
            throw new Error("ipaddr: address outside defined range");
          }
          results.push(parseIntAuto(ref[0]));
          results.push(parseIntAuto(ref[1]));
          results.push(value >> 8 & 255);
          results.push(value & 255);
          return results;
        }();
      } else {
        return null;
      }
    };
    ipaddr.IPv4.subnetMaskFromPrefixLength = function(prefix) {
      prefix = parseInt(prefix);
      if (Number.isNaN(prefix) || prefix < 0 || prefix > 32) {
        throw new Error("ipaddr: invalid IPv4 prefix length");
      }
      const octets = [0, 0, 0, 0];
      let j = 0;
      const filledOctetCount = Math.floor(prefix / 8);
      while (j < filledOctetCount) {
        octets[j] = 255;
        j++;
      }
      if (filledOctetCount < 4) {
        octets[filledOctetCount] = Math.pow(2, prefix % 8) - 1 << 8 - prefix % 8;
      }
      return new this(octets);
    };
    ipaddr.IPv6 = function() {
      function IPv6(parts, zoneId) {
        let i, part;
        if (parts.length === 16) {
          this.parts = [];
          for (i = 0;i <= 14; i += 2) {
            this.parts.push(parts[i] << 8 | parts[i + 1]);
          }
        } else if (parts.length === 8) {
          this.parts = parts;
        } else {
          throw new Error("ipaddr: ipv6 part count should be 8 or 16");
        }
        for (i = 0;i < this.parts.length; i++) {
          part = this.parts[i];
          if (!(0 <= part && part <= 65535)) {
            throw new Error("ipaddr: ipv6 part should fit in 16 bits");
          }
        }
        if (zoneId) {
          this.zoneId = zoneId;
        }
      }
      IPv6.prototype.SpecialRanges = {
        unspecified: [new IPv6([0, 0, 0, 0, 0, 0, 0, 0]), 128],
        linkLocal: [new IPv6([65152, 0, 0, 0, 0, 0, 0, 0]), 10],
        multicast: [new IPv6([65280, 0, 0, 0, 0, 0, 0, 0]), 8],
        loopback: [new IPv6([0, 0, 0, 0, 0, 0, 0, 1]), 128],
        uniqueLocal: [new IPv6([64512, 0, 0, 0, 0, 0, 0, 0]), 7],
        ipv4Mapped: [new IPv6([0, 0, 0, 0, 0, 65535, 0, 0]), 96],
        deprecatedSiteLocal: [new IPv6([65216, 0, 0, 0, 0, 0, 0, 0]), 10],
        discard: [new IPv6([256, 0, 0, 0, 0, 0, 0, 0]), 64],
        rfc6145: [new IPv6([0, 0, 0, 0, 65535, 0, 0, 0]), 96],
        rfc6052: [
          [new IPv6([100, 65435, 0, 0, 0, 0, 0, 0]), 96],
          [new IPv6([100, 65435, 1, 0, 0, 0, 0, 0]), 48]
        ],
        "6to4": [new IPv6([8194, 0, 0, 0, 0, 0, 0, 0]), 16],
        teredo: [new IPv6([8193, 0, 0, 0, 0, 0, 0, 0]), 32],
        benchmarking: [new IPv6([8193, 2, 0, 0, 0, 0, 0, 0]), 48],
        amt: [new IPv6([8193, 3, 0, 0, 0, 0, 0, 0]), 32],
        as112v6: [
          [new IPv6([8193, 4, 274, 0, 0, 0, 0, 0]), 48],
          [new IPv6([9760, 79, 32768, 0, 0, 0, 0, 0]), 48]
        ],
        deprecatedOrchid: [new IPv6([8193, 16, 0, 0, 0, 0, 0, 0]), 28],
        orchid2: [new IPv6([8193, 32, 0, 0, 0, 0, 0, 0]), 28],
        droneRemoteIdProtocolEntityTags: [new IPv6([8193, 48, 0, 0, 0, 0, 0, 0]), 28],
        segmentRouting: [new IPv6([24320, 0, 0, 0, 0, 0, 0, 0]), 16],
        reserved: [
          [new IPv6([8193, 0, 0, 0, 0, 0, 0, 0]), 23],
          [new IPv6([8193, 3512, 0, 0, 0, 0, 0, 0]), 32],
          [new IPv6([16383, 0, 0, 0, 0, 0, 0, 0]), 20]
        ]
      };
      IPv6.prototype.isIPv4MappedAddress = function() {
        return this.range() === "ipv4Mapped";
      };
      IPv6.prototype.kind = function() {
        return "ipv6";
      };
      IPv6.prototype.match = function(other, cidrRange) {
        let ref;
        if (cidrRange === undefined) {
          ref = other;
          other = ref[0];
          cidrRange = ref[1];
        }
        if (other.kind() !== "ipv6") {
          throw new Error("ipaddr: cannot match ipv6 address with non-ipv6 one");
        }
        return matchCIDR(this.parts, other.parts, 16, cidrRange);
      };
      IPv6.prototype.prefixLengthFromSubnetMask = function() {
        let cidr = 0;
        let stop = false;
        const zerotable = {
          0: 16,
          32768: 15,
          49152: 14,
          57344: 13,
          61440: 12,
          63488: 11,
          64512: 10,
          65024: 9,
          65280: 8,
          65408: 7,
          65472: 6,
          65504: 5,
          65520: 4,
          65528: 3,
          65532: 2,
          65534: 1,
          65535: 0
        };
        let part, zeros;
        for (let i = 7;i >= 0; i -= 1) {
          part = this.parts[i];
          if (part in zerotable) {
            zeros = zerotable[part];
            if (stop && zeros !== 0) {
              return null;
            }
            if (zeros !== 16) {
              stop = true;
            }
            cidr += zeros;
          } else {
            return null;
          }
        }
        return 128 - cidr;
      };
      IPv6.prototype.range = function() {
        return ipaddr.subnetMatch(this, this.SpecialRanges);
      };
      IPv6.prototype.toByteArray = function() {
        let part;
        const bytes = [];
        const ref = this.parts;
        for (let i = 0;i < ref.length; i++) {
          part = ref[i];
          bytes.push(part >> 8);
          bytes.push(part & 255);
        }
        return bytes;
      };
      IPv6.prototype.toFixedLengthString = function() {
        const addr = function() {
          const results = [];
          for (let i = 0;i < this.parts.length; i++) {
            results.push(padPart(this.parts[i].toString(16), 4));
          }
          return results;
        }.call(this).join(":");
        let suffix = "";
        if (this.zoneId) {
          suffix = `%${this.zoneId}`;
        }
        return addr + suffix;
      };
      IPv6.prototype.toIPv4Address = function() {
        if (!this.isIPv4MappedAddress()) {
          throw new Error("ipaddr: trying to convert a generic ipv6 address to ipv4");
        }
        const ref = this.parts.slice(-2);
        const high = ref[0];
        const low = ref[1];
        return new ipaddr.IPv4([high >> 8, high & 255, low >> 8, low & 255]);
      };
      IPv6.prototype.toNormalizedString = function() {
        const addr = function() {
          const results = [];
          for (let i = 0;i < this.parts.length; i++) {
            results.push(this.parts[i].toString(16));
          }
          return results;
        }.call(this).join(":");
        let suffix = "";
        if (this.zoneId) {
          suffix = `%${this.zoneId}`;
        }
        return addr + suffix;
      };
      IPv6.prototype.toRFC5952String = function() {
        const regex = /((^|:)(0(:|$)){2,})/g;
        let suffix = "";
        if (this.zoneId) {
          suffix = `%${this.zoneId}`;
        }
        const normalized = this.toNormalizedString();
        const string = normalized.slice(0, normalized.length - suffix.length);
        let bestMatchIndex = 0;
        let bestMatchLength = -1;
        let bestMatchGroups = -1;
        let match;
        while (match = regex.exec(string)) {
          const groups = (match[0].match(/0/g) || []).length;
          if (groups > bestMatchGroups) {
            bestMatchGroups = groups;
            bestMatchIndex = match.index;
            bestMatchLength = match[0].length;
          }
        }
        if (bestMatchLength < 0) {
          return string + suffix;
        }
        return `${string.substring(0, bestMatchIndex)}::${string.substring(bestMatchIndex + bestMatchLength)}${suffix}`;
      };
      IPv6.prototype.toString = function() {
        return this.toRFC5952String();
      };
      return IPv6;
    }();
    ipaddr.IPv6.broadcastAddressFromCIDR = function(string) {
      try {
        const cidr = this.parseCIDR(string);
        const ipInterfaceOctets = cidr[0].toByteArray();
        const subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
        const octets = [];
        let i = 0;
        while (i < 16) {
          octets.push(parseInt(ipInterfaceOctets[i], 10) | parseInt(subnetMaskOctets[i], 10) ^ 255);
          i++;
        }
        return new this(octets);
      } catch (e) {
        throw new Error("ipaddr: the address does not have IPv6 CIDR format", { cause: e });
      }
    };
    ipaddr.IPv6.isIPv6 = function(string) {
      return this.parser(string) !== null;
    };
    ipaddr.IPv6.isValid = function(string) {
      if (typeof string === "string" && string.indexOf(":") === -1) {
        return false;
      }
      try {
        const addr = this.parser(string);
        new this(addr.parts, addr.zoneId);
        return true;
      } catch {
        return false;
      }
    };
    ipaddr.IPv6.isValidCIDR = function(string) {
      if (typeof string === "string" && string.indexOf(":") === -1) {
        return false;
      }
      try {
        this.parseCIDR(string);
        return true;
      } catch {
        return false;
      }
    };
    ipaddr.IPv6.networkAddressFromCIDR = function(string) {
      let cidr, i, ipInterfaceOctets, octets, subnetMaskOctets;
      try {
        cidr = this.parseCIDR(string);
        ipInterfaceOctets = cidr[0].toByteArray();
        subnetMaskOctets = this.subnetMaskFromPrefixLength(cidr[1]).toByteArray();
        octets = [];
        i = 0;
        while (i < 16) {
          octets.push(parseInt(ipInterfaceOctets[i], 10) & parseInt(subnetMaskOctets[i], 10));
          i++;
        }
        return new this(octets);
      } catch (e) {
        throw new Error("ipaddr: the address does not have IPv6 CIDR format", { cause: e });
      }
    };
    ipaddr.IPv6.parse = function(string) {
      const addr = this.parser(string);
      if (addr === null) {
        throw new Error("ipaddr: string is not formatted like an IPv6 Address");
      }
      return new this(addr.parts, addr.zoneId);
    };
    ipaddr.IPv6.parseCIDR = function(string) {
      let maskLength, match, parsed;
      if (match = string.match(/^(.+)\/(\d+)$/)) {
        maskLength = parseInt(match[2]);
        if (maskLength >= 0 && maskLength <= 128) {
          parsed = [this.parse(match[1]), maskLength];
          Object.defineProperty(parsed, "toString", {
            value: function() {
              return this.join("/");
            }
          });
          return parsed;
        }
      }
      throw new Error("ipaddr: string is not formatted like an IPv6 CIDR range");
    };
    ipaddr.IPv6.parser = function(string) {
      let addr, i, match, octet, octets, zoneId;
      if (match = string.match(ipv6Regexes.deprecatedTransitional)) {
        return this.parser(`::ffff:${match[1]}`);
      }
      if (ipv6Regexes.native.test(string)) {
        return expandIPv6(string, 8);
      }
      if (match = string.match(ipv6Regexes.transitional)) {
        zoneId = match[6] || "";
        addr = match[1];
        if (!match[1].endsWith("::")) {
          addr = addr.slice(0, -1);
        }
        addr = expandIPv6(addr + zoneId, 6);
        if (addr && addr.parts) {
          octets = [
            parseInt(match[2]),
            parseInt(match[3]),
            parseInt(match[4]),
            parseInt(match[5])
          ];
          for (i = 0;i < octets.length; i++) {
            octet = octets[i];
            if (!(0 <= octet && octet <= 255)) {
              return null;
            }
          }
          addr.parts.push(octets[0] << 8 | octets[1]);
          addr.parts.push(octets[2] << 8 | octets[3]);
          return {
            parts: addr.parts,
            zoneId: addr.zoneId
          };
        }
      }
      return null;
    };
    ipaddr.IPv6.subnetMaskFromPrefixLength = function(prefix) {
      prefix = parseInt(prefix);
      if (Number.isNaN(prefix) || prefix < 0 || prefix > 128) {
        throw new Error("ipaddr: invalid IPv6 prefix length");
      }
      const octets = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      let j = 0;
      const filledOctetCount = Math.floor(prefix / 8);
      while (j < filledOctetCount) {
        octets[j] = 255;
        j++;
      }
      if (filledOctetCount < 16) {
        octets[filledOctetCount] = Math.pow(2, prefix % 8) - 1 << 8 - prefix % 8;
      }
      return new this(octets);
    };
    ipaddr.fromByteArray = function(bytes) {
      const length = bytes.length;
      if (length === 4) {
        return new ipaddr.IPv4(bytes);
      } else if (length === 16) {
        return new ipaddr.IPv6(bytes);
      } else {
        throw new Error("ipaddr: the binary input is neither an IPv6 nor IPv4 address");
      }
    };
    ipaddr.isValid = function(string) {
      return ipaddr.IPv6.isValid(string) || ipaddr.IPv4.isValid(string);
    };
    ipaddr.isValidCIDR = function(string) {
      return ipaddr.IPv6.isValidCIDR(string) || ipaddr.IPv4.isValidCIDR(string);
    };
    ipaddr.parse = function(string) {
      if (ipaddr.IPv6.isValid(string)) {
        return ipaddr.IPv6.parse(string);
      } else if (ipaddr.IPv4.isValid(string)) {
        return ipaddr.IPv4.parse(string);
      } else {
        throw new Error("ipaddr: the address has neither IPv6 nor IPv4 format");
      }
    };
    ipaddr.parseCIDR = function(string) {
      try {
        return ipaddr.IPv6.parseCIDR(string);
      } catch {
        try {
          return ipaddr.IPv4.parseCIDR(string);
        } catch (e) {
          throw new Error("ipaddr: the address has neither IPv6 nor IPv4 CIDR format", { cause: e });
        }
      }
    };
    ipaddr.process = function(string) {
      const addr = this.parse(string);
      if (addr.kind() === "ipv6" && addr.isIPv4MappedAddress()) {
        return addr.toIPv4Address();
      } else {
        return addr;
      }
    };
    ipaddr.subnetMatch = function(address, rangeList, defaultName) {
      let i, rangeName, rangeSubnets, subnet;
      if (defaultName === undefined || defaultName === null) {
        defaultName = "unicast";
      }
      for (rangeName in rangeList) {
        if (Object.prototype.hasOwnProperty.call(rangeList, rangeName)) {
          rangeSubnets = rangeList[rangeName];
          if (rangeSubnets[0] && !(rangeSubnets[0] instanceof Array)) {
            rangeSubnets = [rangeSubnets];
          }
          for (i = 0;i < rangeSubnets.length; i++) {
            subnet = rangeSubnets[i];
            if (address.kind() === subnet[0].kind() && address.match.apply(address, subnet)) {
              return rangeName;
            }
          }
        }
      }
      return defaultName;
    };
    if (typeof module !== "undefined" && module.exports) {
      module.exports = ipaddr;
    } else {
      root.ipaddr = ipaddr;
    }
  })(exports);
});

// src/online/handler.ts
import { randomUUID as randomUUID2 } from "node:crypto";

// src/core/errors.ts
class ServiceError extends Error {
  kind;
  httpStatus;
  retryable;
  constructor(kind, message, options = {}) {
    super(message);
    this.name = "ServiceError";
    this.kind = kind;
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable ?? false;
  }
}
function asServiceError(error, fallbackKind = "internal") {
  if (error instanceof ServiceError) {
    return error;
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return new ServiceError("timeout", "The request timed out.");
  }
  return new ServiceError(fallbackKind, "The operation could not be completed.");
}
function sanitizeMessage(value, maxLength = 300) {
  const collapsed = value.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) {
    return collapsed;
  }
  return `${collapsed.slice(0, maxLength)}…`;
}
function httpStatusToErrorKind(status) {
  if (status === 401 || status === 403)
    return "http_auth";
  if (status === 429)
    return "http_rate_limit";
  if (status === 404)
    return "http_not_found";
  if (status === 300 || status === 301 || status === 302 || status === 303 || status === 307 || status === 308) {
    return "redirect";
  }
  if (status >= 400 && status < 500)
    return "http_bad_request";
  if (status >= 500)
    return "http_server";
  return "protocol";
}
function looksLikeUnsupportedInput(status, message) {
  if (![400, 415, 422].includes(status)) {
    return false;
  }
  const normalized = message.toLowerCase();
  const mentionsInput = /(image|audio|video|image_url|input_audio|inline.?data|media.?type|modalit|content.?type)/.test(normalized);
  const mentionsRejection = /(not supported|unsupported|unrecognized|invalid|does not support|only supports|not allowed)/.test(normalized);
  return mentionsInput && mentionsRejection;
}

// src/core/http.ts
var import_ipaddr = __toESM(require_ipaddr(), 1);
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
function hostWithoutBrackets(hostname) {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}
function isPublicAddress(address) {
  try {
    let parsed = import_ipaddr.default.parse(address);
    if (parsed.kind() === "ipv6") {
      const ipv6 = parsed;
      if (ipv6.isIPv4MappedAddress()) {
        parsed = ipv6.toIPv4Address();
      }
    }
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}
function normalizeAddressFamily(family) {
  return family === 6 ? 6 : 4;
}
async function resolveTarget(hostname, policy) {
  const host = hostWithoutBrackets(hostname);
  const ipVersion = net.isIP(host);
  if (ipVersion) {
    const address = ipVersion === 6 ? host : host;
    if (!policy.allowPrivateNetwork && !isPublicAddress(address)) {
      throw new ServiceError("blocked_target", "The target resolves to a non-public address.");
    }
    return [{ address, family: normalizeAddressFamily(ipVersion) }];
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new ServiceError("network", "The target host name could not be resolved.");
  }
  if (records.length === 0) {
    throw new ServiceError("network", "The target host name did not resolve to an address.");
  }
  if (!policy.allowPrivateNetwork && records.some((record) => !isPublicAddress(record.address))) {
    throw new ServiceError("blocked_target", "The target resolves to a non-public address.");
  }
  return records.map((record) => ({
    address: record.address,
    family: normalizeAddressFamily(record.family)
  }));
}
function parseAndValidateBaseUrl(raw, policy, options = {}) {
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ServiceError("invalid_input", "The API address is not a valid URL.");
  }
  if (url.username || url.password) {
    throw new ServiceError("invalid_input", "The API address must not contain credentials.");
  }
  if (url.hash) {
    throw new ServiceError("invalid_input", "The API address must not contain a fragment.");
  }
  if (url.search && !options.allowQuery) {
    throw new ServiceError("invalid_input", "The API address must not contain query parameters.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new ServiceError("invalid_input", "Only HTTP and HTTPS API addresses are supported.");
  }
  if (url.protocol === "http:" && !policy.allowInsecureHttp) {
    throw new ServiceError("insecure_transport", "Plain HTTP is not enabled for this deployment. Use an HTTPS address.");
  }
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ServiceError("invalid_input", "The API address has an invalid port.");
  }
  if (policy.allowedPorts && !policy.allowedPorts.includes(port)) {
    throw new ServiceError("blocked_target", `Port ${port} is not allowed for model tests.`);
  }
  return url;
}
async function openHttpStream(options) {
  const url = parseAndValidateBaseUrl(options.url, options.policy, { allowQuery: true });
  const addresses = await resolveTarget(url.hostname, options.policy);
  const transport = url.protocol === "https:" ? https : http;
  const body = Buffer.from(options.body, "utf8");
  const port = Number(url.port || (url.protocol === "https:" ? 443 : 80));
  const lookup = (_hostname, lookupOptions, callback) => {
    if (typeof lookupOptions === "object" && lookupOptions !== null && "all" in lookupOptions && lookupOptions.all) {
      callback(null, addresses.map((item) => ({ address: item.address, family: item.family })));
      return;
    }
    callback(null, addresses[0].address, addresses[0].family);
  };
  return await new Promise((resolve, reject) => {
    let settled = false;
    let timedOut = false;
    let response;
    const req = transport.request({
      protocol: url.protocol,
      hostname: hostWithoutBrackets(url.hostname),
      port,
      path: `${url.pathname}${url.search}`,
      method: options.method,
      headers: {
        ...options.headers,
        "content-type": "application/json",
        "content-length": String(body.length),
        accept: "text/event-stream, application/json",
        "user-agent": "model-service-test/0.1"
      },
      lookup,
      agent: false
    }, (incoming) => {
      response = incoming;
      if (settled) {
        incoming.destroy();
        return;
      }
      settled = true;
      const stream = async function* () {
        let totalBytes = 0;
        try {
          for await (const chunk of incoming) {
            totalBytes += chunk.length;
            if (totalBytes > options.policy.maxResponseBytes) {
              throw new ServiceError("protocol", "The target response exceeded the size limit.");
            }
            yield chunk;
          }
          if (timedOut) {
            throw new ServiceError("timeout", "The request exceeded the time limit.");
          }
        } catch (error) {
          if (timedOut) {
            throw new ServiceError("timeout", "The request exceeded the time limit.");
          }
          if (error instanceof ServiceError) {
            throw error;
          }
          throw new ServiceError("network", "The response stream was interrupted.");
        } finally {
          clearTimeout(timer);
        }
      }();
      resolve({
        statusCode: incoming.statusCode ?? 0,
        headers: incoming.headers,
        stream
      });
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (response) {
        response.destroy();
      } else {
        req.destroy();
      }
    }, options.policy.timeoutMs);
    req.once("error", (error) => {
      clearTimeout(timer);
      if (settled) {
        return;
      }
      settled = true;
      if (timedOut) {
        reject(new ServiceError("timeout", "The request exceeded the time limit."));
      } else {
        reject(new ServiceError("network", `The target could not be reached${error.code ? ` (${error.code})` : ""}.`));
      }
    });
    req.end(body);
  });
}
async function readTextLimited(stream, maxBytes) {
  let total = 0;
  const chunks = [];
  for await (const chunk of stream) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new ServiceError("protocol", "The target response exceeded the size limit.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
function safeErrorSummary(value) {
  return sanitizeMessage(value.replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]"));
}

// src/core/report.ts
function valuesByMetric(steps, getter) {
  const values = [];
  for (const step of steps) {
    if (step.result?.status !== "completed" || !step.result.metrics)
      continue;
    const value = getter(step.result.metrics);
    if (value !== null && Number.isFinite(value)) {
      values.push(value);
    }
  }
  return values;
}
function range(values) {
  if (values.length === 0)
    return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return {
    count: sorted.length,
    median: Math.round(median * 100) / 100,
    min: Math.round(sorted[0] * 100) / 100,
    max: Math.round(sorted[sorted.length - 1] * 100) / 100
  };
}
function scenarioReport(run, scenario, label) {
  const steps = run.steps.filter((step) => step.scenario === scenario && step.variant !== "warmup");
  const completed = steps.filter((step) => step.result?.status === "completed");
  const checked = completed.filter((step) => typeof step.result?.check?.passed === "boolean");
  const correct = checked.filter((step) => step.result?.check?.passed === true);
  return {
    scenario,
    label,
    plannedSamples: steps.length,
    completedSamples: completed.length,
    correctSamples: correct.length,
    checkedSamples: checked.length,
    ttftMs: range(valuesByMetric(completed, (metrics) => metrics.ttftMs)),
    ttftAnswerMs: range(valuesByMetric(completed, (metrics) => metrics.ttftAnswerMs)),
    tpotMs: range(valuesByMetric(completed, (metrics) => metrics.tpotMs)),
    outputTokensPerSecond: range(valuesByMetric(completed, (metrics) => metrics.outputTokensPerSecond)),
    totalMs: range(valuesByMetric(completed, (metrics) => metrics.totalMs))
  };
}
function cacheRound(run, variant) {
  const step = run.steps.find((candidate) => candidate.scenario === "cache.prefix" && candidate.variant === variant);
  if (!step)
    return null;
  const metrics = step.result?.metrics;
  return {
    stepId: step.id,
    completed: step.result?.status === "completed" && Boolean(metrics),
    inputTokens: metrics?.inputTokens ?? null,
    cacheReadInputTokens: metrics?.cacheReadInputTokens ?? null,
    cacheWriteInputTokens: metrics?.cacheWriteInputTokens ?? null,
    cacheHitRate: metrics?.cacheHitRate ?? null,
    errorKind: step.result?.error?.kind ?? null
  };
}
function buildCacheReport(run) {
  const cold = cacheRound(run, "cold");
  const warm = cacheRound(run, "warm");
  if (!cold && !warm) {
    return {
      status: "not_applicable",
      message: "This run did not include the fixed-prefix cache scenario.",
      cold: null,
      warm: null
    };
  }
  if (!cold?.completed || !warm?.completed) {
    return {
      status: "not_completed",
      message: "The cold or warm cache request did not complete, so cache hit cannot be determined.",
      cold,
      warm
    };
  }
  if (warm.cacheReadInputTokens === null) {
    return {
      status: "not_observable",
      message: "The interface did not return a cache-read usage field for the warm request.",
      cold,
      warm
    };
  }
  if (warm.cacheReadInputTokens > 0) {
    return {
      status: "observed",
      message: "The warm request reported cached input tokens read from the provider cache.",
      cold,
      warm
    };
  }
  return {
    status: "not_observed",
    message: "The warm request completed but reported zero cached input tokens.",
    cold,
    warm
  };
}
function modalityReport(run, capabilities) {
  const reports = [];
  for (const modality of ["image", "audio", "video"]) {
    const step = run.steps.find((candidate) => candidate.scenario === `modality.${modality}`);
    if (step?.result?.capability) {
      reports.push({
        modality,
        status: step.result.capability.status,
        reason: step.result.capability.reason ?? ""
      });
      continue;
    }
    if (!capabilities.modalities.includes(modality)) {
      reports.push({
        modality,
        status: "not_applicable",
        reason: "The selected protocol has no standard input format for this modality."
      });
      continue;
    }
    reports.push({
      modality,
      status: "not_tested",
      reason: step ? "This step did not finish and no capability conclusion is available." : "This modality was not included."
    });
  }
  return reports;
}
function modalityWord(report) {
  const name = report.modality === "image" ? "图片" : report.modality === "audio" ? "音频" : "视频";
  if (report.status === "supported")
    return `${name}支持`;
  if (report.status === "rejected")
    return `${name}被拒绝`;
  if (report.status === "inconclusive")
    return `${name}无法确认`;
  if (report.status === "not_tested")
    return `${name}未测`;
  return `${name}不适用`;
}
function buildSummary(run, performance2, modalities, cache) {
  const basic = performance2.find((scenario) => scenario.scenario === "text.basic");
  const text = basic && basic.completedSamples > 0 ? "文字接口可用" : "文字接口未完成可用测试";
  const modalityText = modalities.map(modalityWord).join("；");
  const cacheText = cache.status === "observed" ? "缓存观测到命中" : cache.status === "not_observed" ? "缓存未观测到读取" : cache.status === "not_observable" ? "缓存无法观测" : cache.status === "not_completed" ? "缓存测试未完成" : "缓存测试不适用";
  return `${text}；${modalityText}；${cacheText}。`;
}
function buildReport(run, capabilities) {
  const performance2 = [
    scenarioReport(run, "text.basic", "短问答"),
    scenarioReport(run, "text.long-output", "持续输出"),
    scenarioReport(run, "context.long", "长输入")
  ];
  const cache = buildCacheReport(run);
  const modalities = modalityReport(run, capabilities);
  const notes = [
    "性能数字从测试执行端发出请求开始计时，包含连接和网络开销；它不是纯模型推理速度。",
    "缓存结论只依据接口返回的用量字段；未观测到不等于该服务不支持缓存。",
    "本报告只说明本次目标、协议、模型和测试规范下的结果，不判断模型厂商或上游。"
  ];
  if (run.steps.some((step) => step.result?.metrics && step.result.metrics.ttftMs === null)) {
    notes.push("至少一个步骤没有可用的流式首 token 时间，因此该步骤不参与 TTFT 和 TPOT 统计。");
  }
  const finishedAt = [...run.steps].map((step) => step.result?.finishedAt).filter((value) => Boolean(value)).sort().at(-1) ?? run.updatedAt;
  return {
    schemaVersion: "1",
    summary: buildSummary(run, performance2, modalities, cache),
    runId: run.id,
    suite: run.suite,
    suiteVersion: run.suiteVersion,
    target: run.target,
    createdAt: run.createdAt,
    finishedAt,
    performance: performance2,
    cache,
    modalities,
    notes,
    steps: run.steps
  };
}

// src/core/runs.ts
import { randomBytes, randomUUID } from "node:crypto";

// src/core/png.ts
import { deflateSync } from "node:zlib";
var crcTable = (() => {
  const table = new Uint32Array(256);
  for (let index = 0;index < 256; index += 1) {
    let value = index;
    for (let bit = 0;bit < 8; bit += 1) {
      value = value & 1 ? 3988292384 ^ value >>> 1 : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 4294967295;
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8;
  }
  return (crc ^ 4294967295) >>> 0;
}
function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, checksum]);
}
function encodePng(width, height, pixel) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0;y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    for (let x = 0;x < width; x += 1) {
      const [red, green, blue] = pixel(x, y);
      const offset = rowStart + 1 + x * 4;
      raw[offset] = red;
      raw[offset + 1] = green;
      raw[offset + 2] = blue;
      raw[offset + 3] = 255;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

// src/core/rng.ts
import { createHash } from "node:crypto";

class DeterministicRng {
  counter = 0;
  bytes = Buffer.alloc(0);
  offset = 0;
  seed;
  constructor(seed) {
    this.seed = seed;
  }
  refill() {
    const hash = createHash("sha256");
    hash.update(this.seed);
    hash.update(":");
    hash.update(String(this.counter));
    this.counter += 1;
    this.bytes = hash.digest();
    this.offset = 0;
  }
  nextByte() {
    if (this.offset >= this.bytes.length) {
      this.refill();
    }
    return this.bytes[this.offset++];
  }
  nextUint32() {
    return (this.nextByte() << 24 >>> 0) + (this.nextByte() << 16) + (this.nextByte() << 8) + this.nextByte();
  }
  int(minInclusive, maxExclusive) {
    if (maxExclusive <= minInclusive) {
      throw new Error("Invalid random range");
    }
    return minInclusive + this.nextUint32() % (maxExclusive - minInclusive);
  }
  pick(items) {
    if (items.length === 0) {
      throw new Error("Cannot pick from an empty list");
    }
    return items[this.int(0, items.length)];
  }
  shuffle(items) {
    const copy = [...items];
    for (let index = copy.length - 1;index > 0; index -= 1) {
      const swapIndex = this.int(0, index + 1);
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }
  code(length, alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789") {
    let result = "";
    for (let index = 0;index < length; index += 1) {
      result += alphabet[this.int(0, alphabet.length)];
    }
    return result;
  }
}

// src/core/video-assets.ts
var VIDEO_ASSETS = [
  {
    id: "red_green_blue",
    secondColor: "绿色",
    aliases: [
      "绿色",
      "绿",
      "green"
    ],
    mimeType: "video/mp4",
    dataBase64: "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"
  },
  {
    id: "blue_yellow_purple",
    secondColor: "黄色",
    aliases: [
      "黄色",
      "黄",
      "yellow"
    ],
    mimeType: "video/mp4",
    dataBase64: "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"
  },
  {
    id: "green_purple_red",
    secondColor: "紫色",
    aliases: [
      "紫色",
      "紫",
      "purple",
      "violet"
    ],
    mimeType: "video/mp4",
    dataBase64: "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"
  },
  {
    id: "yellow_blue_orange",
    secondColor: "蓝色",
    aliases: [
      "蓝色",
      "蓝",
      "blue"
    ],
    mimeType: "video/mp4",
    dataBase64: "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"
  },
  {
    id: "purple_red_green",
    secondColor: "红色",
    aliases: [
      "红色",
      "红",
      "red"
    ],
    mimeType: "video/mp4",
    dataBase64: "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"
  }
];

// src/core/wav.ts
function writeString(buffer, offset, value) {
  buffer.write(value, offset, "ascii");
}
function encodeBeepWav(beepCount) {
  const sampleRate = 16000;
  const beepSeconds = 0.16;
  const gapSeconds = 0.16;
  const leadingSilence = 0.12;
  const beepSamples = Math.floor(sampleRate * beepSeconds);
  const gapSamples = Math.floor(sampleRate * gapSeconds);
  const leadSamples = Math.floor(sampleRate * leadingSilence);
  const totalSamples = leadSamples + beepCount * beepSamples + (beepCount - 1) * gapSamples;
  const data = Buffer.alloc(totalSamples * 2);
  let cursor = leadSamples;
  for (let beep = 0;beep < beepCount; beep += 1) {
    for (let index = 0;index < beepSamples; index += 1) {
      const sampleIndex = cursor + index;
      const envelope = Math.min(1, index / 120, (beepSamples - index) / 120);
      const value = Math.sin(2 * Math.PI * 880 * index / sampleRate) * 0.4 * Math.max(0, envelope);
      data.writeInt16LE(Math.round(value * 32767), sampleIndex * 2);
    }
    cursor += beepSamples + gapSamples;
  }
  const header = Buffer.alloc(44);
  writeString(header, 0, "RIFF");
  header.writeUInt32LE(36 + data.length, 4);
  writeString(header, 8, "WAVE");
  writeString(header, 12, "fmt ");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  writeString(header, 36, "data");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// src/core/suites.ts
var SUITE_VERSION = "2026-12-17.1";
var CACHE_WAIT_MS = 1500;
var BASIC_SAMPLE_COUNT = 3;
var CACHE_PREFIX_TARGET_CHARS = 18000;
var LONG_CONTEXT_TARGET_CHARS = 9000;
function addStep(steps, scenario, variant, label, waitBeforeMs) {
  steps.push({
    id: `${scenario}:${variant}`,
    ordinal: steps.length + 1,
    scenario,
    variant,
    label,
    ...waitBeforeMs !== undefined ? { waitBeforeMs } : {}
  });
}
function buildSuitePlan(protocol, suite, capabilities) {
  const steps = [];
  addStep(steps, "text.basic", "warmup", "文字问答 · 预热（不计入统计）");
  for (let sample = 1;sample <= BASIC_SAMPLE_COUNT; sample += 1) {
    addStep(steps, "text.basic", `sample-${sample}`, `文字问答 · 第 ${sample} 次采样`);
  }
  addStep(steps, "cache.prefix", "cold", "固定前缀重放 · 冷请求");
  addStep(steps, "cache.prefix", "warm", "固定前缀重放 · 热请求", CACHE_WAIT_MS);
  if (suite === "full") {
    addStep(steps, "text.long-output", "sample-1", "持续输出");
    addStep(steps, "context.long", "sample-1", "长输入回忆");
  }
  for (const modality of capabilities.modalities) {
    addStep(steps, `modality.${modality}`, "sample-1", `${modalityLabel(modality)}输入`);
  }
  return steps;
}
function modalityLabel(modality) {
  if (modality === "image")
    return "图片";
  if (modality === "audio")
    return "音频";
  return "视频";
}
function cleanAnswer(answer) {
  return answer.trim().replace(/^```[a-zA-Z0-9_-]*\s*/, "").replace(/\s*```$/, "").replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "").replace(/[。.!！]+$/g, "").trim();
}
function normalizedLower(answer) {
  return cleanAnswer(answer).toLowerCase();
}
function containsCode(answer, expected) {
  return normalizedLower(answer).includes(expected.toLowerCase());
}
function checkCoordinate(answer, row, col) {
  const candidate = cleanAnswer(answer);
  const match = /^\D*([12])\D+([12])\D*$/.exec(candidate);
  return match !== null && Number(match[1]) === row && Number(match[2]) === col;
}
function checkSingleNumber(answer, expected) {
  const candidate = cleanAnswer(answer);
  const match = /^\D*(\d+)\D*$/.exec(candidate);
  return match !== null && Number(match[1]) === expected;
}
function checkLongOutput(answer) {
  const numbers = cleanAnswer(answer).match(/\d+/g)?.map((value) => Number(value));
  if (!numbers || numbers.length !== 80)
    return false;
  return numbers.every((value, index) => value === index + 1);
}
function makeManual(rng, targetChars, facts) {
  const chunks = [
    `MODEL SERVICE TEST MAINTENANCE MANUAL`,
    `Document nonce: ${rng.code(10)}`,
    ""
  ];
  let index = 1;
  while (chunks.join(`
`).length < targetChars) {
    const section = index.toString().padStart(4, "0");
    const code = rng.code(5);
    chunks.push(`Record ${section}: Routine inspection entry for equipment ${rng.code(4)}. ` + `The service interval is ${rng.int(2, 48)} hours and the reference code is ${code}. ` + "If the indicator is steady, continue the routine inspection and record the result. " + "If the indicator flickers, repeat the observation before drawing a conclusion.");
    if (index === Math.floor(targetChars / 240)) {
      for (const fact of facts) {
        chunks.push(`IMPORTANT FACT for ${fact.label}: ${fact.value}`);
      }
    }
    index += 1;
  }
  for (const fact of facts) {
    const sentence = `IMPORTANT FACT for ${fact.label}: ${fact.value}`;
    if (!chunks.includes(sentence)) {
      chunks.push(sentence);
    }
  }
  return chunks.join(`
`);
}
function sharedSystem() {
  return "你正在接受接口测试。严格遵循格式要求，只输出最终要求的内容，不解释，不展示推理过程。";
}
function materializeStep(run, step) {
  const seed = `${run.seed}:${step.scenario}${step.scenario === "cache.prefix" ? "" : `:${step.id}`}`;
  const rng = new DeterministicRng(seed);
  if (step.scenario === "text.basic") {
    const expected = rng.code(6);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: "text",
            text: `请原样输出这个验证码：${expected}。只输出验证码，不要解释。`
          }
        ],
        maxOutputTokens: 16
      },
      expected,
      checkMethod: "code_contained",
      check: (answer) => containsCode(answer, expected)
    };
  }
  if (step.scenario === "text.long-output") {
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: "text",
            text: "请从 1 开始，按每行一个数字连续写到 80，只输出数字，不要写其他文字。"
          }
        ],
        maxOutputTokens: 640
      },
      checkMethod: "numbers_1_to_80",
      check: checkLongOutput
    };
  }
  if (step.scenario === "context.long") {
    const label = `BLADE-${rng.code(4)}`;
    const expected = rng.code(6);
    const manual = makeManual(new DeterministicRng(`${run.seed}:context.manual`), LONG_CONTEXT_TARGET_CHARS, [
      { label, value: expected }
    ]);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          {
            type: "text",
            text: `${manual}

请只回答设备 ${label} 的校验码。`
          }
        ],
        maxOutputTokens: 16
      },
      expected,
      checkMethod: "code_contained_from_material",
      check: (answer) => containsCode(answer, expected)
    };
  }
  if (step.scenario === "cache.prefix") {
    const materialRng = new DeterministicRng(`${run.seed}:cache.manual`);
    const labelA = `A-${materialRng.code(4)}`;
    const labelB = `B-${materialRng.code(4)}`;
    const valueA = materialRng.code(6);
    const valueB = materialRng.code(6);
    const manual = makeManual(materialRng, CACHE_PREFIX_TARGET_CHARS, [
      { label: labelA, value: valueA },
      { label: labelB, value: valueB }
    ]);
    const isWarm = step.variant === "warm";
    const label = isWarm ? labelB : labelA;
    const expected = isWarm ? valueB : valueA;
    return {
      input: {
        system: sharedSystem(),
        cacheablePrefix: manual,
        parts: [{ type: "text", text: `请只回答 ${label} 的校验码。` }],
        maxOutputTokens: 16
      },
      expected,
      checkMethod: "code_contained_in_shared_prefix",
      check: (answer) => containsCode(answer, expected)
    };
  }
  if (step.scenario === "modality.image") {
    const greenIndex = rng.int(0, 4);
    const palette = [
      [237, 28, 36],
      [0, 112, 192],
      [255, 192, 0],
      [112, 48, 160]
    ];
    const colors = rng.shuffle(palette).slice(0, 3);
    const cells = [];
    let paletteIndex = 0;
    for (let index = 0;index < 4; index += 1) {
      cells.push(index === greenIndex ? [52, 199, 89] : colors[paletteIndex++]);
    }
    const width = 240;
    const height = 240;
    const divider = 8;
    const half = width / 2;
    const png = encodePng(width, height, (x, y) => {
      const dividerX = Math.abs(x - half) <= divider;
      const dividerY = Math.abs(y - half) <= divider;
      if (dividerX || dividerY) {
        return [255, 255, 255];
      }
      const cell = (y >= half ? 2 : 0) + (x >= half ? 1 : 0);
      return cells[cell];
    });
    const row = Math.floor(greenIndex / 2) + 1;
    const col = greenIndex % 2 + 1;
    const expected = `${row},${col}`;
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: "image", mimeType: "image/png", dataBase64: png.toString("base64") },
          {
            type: "text",
            text: "这是一张 2×2 的彩色方格图。绿色格子从上往下、从左往右数，在第几行第几列？只回答两个数字，例如 1,2。"
          }
        ],
        maxOutputTokens: 16
      },
      expected,
      checkMethod: "grid_coordinate",
      check: (answer) => checkCoordinate(answer, row, col),
      capability: "image"
    };
  }
  if (step.scenario === "modality.audio") {
    const beepCount = rng.int(2, 6);
    const wav = encodeBeepWav(beepCount);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: "audio", mimeType: "audio/wav", dataBase64: wav.toString("base64") },
          {
            type: "text",
            text: "请听这段音频，数一数里面有多少次短提示音，只回答数字。"
          }
        ],
        maxOutputTokens: 16
      },
      expected: String(beepCount),
      checkMethod: "single_number",
      check: (answer) => checkSingleNumber(answer, beepCount),
      capability: "audio"
    };
  }
  if (step.scenario === "modality.video") {
    const asset = rng.pick(VIDEO_ASSETS);
    return {
      input: {
        system: sharedSystem(),
        parts: [
          { type: "video", mimeType: asset.mimeType, dataBase64: asset.dataBase64 },
          {
            type: "text",
            text: "请观看这段视频。视频中依次出现了三张单色画面，请回答第二张画面的颜色，只回答颜色名称。"
          }
        ],
        maxOutputTokens: 16
      },
      expected: asset.secondColor,
      checkMethod: "color_alias",
      check: (answer) => asset.aliases.some((alias) => normalizedLower(answer).includes(alias.toLowerCase())),
      capability: "video"
    };
  }
  throw new Error(`No materializer for scenario ${step.scenario}`);
}

// src/core/runs.ts
function createRunRecord(input, capabilities, policy, options = {}) {
  if (input.protocol !== capabilities.id) {
    throw new Error("Protocol capabilities do not match the requested protocol");
  }
  const model = input.model.trim();
  if (!model) {
    throw new Error("Model is required");
  }
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  parseAndValidateBaseUrl(baseUrl, policy);
  const now = (options.now ?? new Date).toISOString();
  return {
    id: options.id ?? randomUUID(),
    createdAt: now,
    updatedAt: now,
    suite: input.suite,
    suiteVersion: SUITE_VERSION,
    target: {
      protocol: input.protocol,
      baseUrl,
      model
    },
    seed: options.seed ?? randomBytes(24).toString("hex"),
    status: "pending",
    steps: buildSuitePlan(input.protocol, input.suite, capabilities).map((step) => ({ ...step }))
  };
}
function toPublicRun(run) {
  const { seed: _seed, ...publicRun } = run;
  return publicRun;
}
function markRemainingSkipped(run, fromOrdinal) {
  for (const step of run.steps) {
    if (step.ordinal >= fromOrdinal && step.result?.status === "pending") {
      step.result = undefined;
    }
    if (step.ordinal >= fromOrdinal && !step.result) {
      step.result = {
        status: "skipped",
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString()
      };
    }
  }
  recomputeRunStatus(run);
}
function cancelRun(run, now = new Date) {
  if (run.steps.every((step) => step.result)) {
    return;
  }
  for (const step of run.steps) {
    if (!step.result) {
      step.result = {
        status: "cancelled",
        startedAt: now.toISOString(),
        finishedAt: now.toISOString()
      };
    } else if (step.result.status === "pending") {
      step.result.status = "cancelled";
    }
  }
  run.status = "cancelled";
  run.updatedAt = now.toISOString();
}
function recomputeRunStatus(run) {
  const results = run.steps.map((step) => step.result);
  if (results.some((result) => result?.status === "cancelled")) {
    run.status = "cancelled";
    return;
  }
  if (results.some((result) => !result)) {
    run.status = results.some((result) => result !== undefined) ? "running" : "pending";
    return;
  }
  const bad = results.some((result) => result?.status === "failed" || result?.status === "timeout" || result?.status === "skipped");
  const good = results.some((result) => result?.status === "completed");
  run.status = bad ? "partial" : "completed";
}
function attachStepResult(run, stepId, result, now = new Date) {
  const step = run.steps.find((candidate) => candidate.id === stepId);
  if (!step) {
    throw new Error("Step not found");
  }
  step.result = result;
  run.updatedAt = now.toISOString();
  recomputeRunStatus(run);
}

// src/protocols/helpers.ts
function getHeader(headers, name) {
  const value = headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value.join(", ");
  }
  return value ?? "";
}
function looksLikeSse(headers) {
  return getHeader(headers, "content-type").toLowerCase().includes("text/event-stream");
}
function parseJsonSafely(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function extractErrorText(raw) {
  const parsed = parseJsonSafely(raw);
  if (parsed && typeof parsed === "object") {
    const record = parsed;
    const error = record.error;
    if (typeof error === "string")
      return error;
    if (error && typeof error === "object") {
      const message = error.message;
      if (typeof message === "string")
        return message;
    }
    if (typeof record.message === "string")
      return record.message;
  }
  return raw;
}
async function failFromResponse(response, maxBytes = 64 * 1024) {
  let raw = "";
  try {
    raw = await readTextLimited(response.stream, maxBytes);
  } catch {}
  const text = safeErrorSummary(extractErrorText(raw) || `HTTP ${response.statusCode}`);
  throw new ServiceError(httpStatusToErrorKind(response.statusCode), text, {
    httpStatus: response.statusCode,
    retryable: response.statusCode === 429 || response.statusCode >= 500
  });
}
function parseDataJson(data) {
  try {
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}
  throw new ServiceError("protocol", "The target returned malformed streaming data.");
}
function buildOpenAIChatUrl(baseUrl) {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, "");
  if (!path) {
    path = "/v1";
  }
  if (!path.endsWith("/chat/completions")) {
    path = `${path}/chat/completions`;
  }
  url.pathname = path;
  return url.toString();
}
function buildResponsesUrl(baseUrl) {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, "");
  if (!path) {
    path = "/v1";
  }
  if (!path.endsWith("/responses")) {
    path = `${path}/responses`;
  }
  url.pathname = path;
  return url.toString();
}
function buildAnthropicUrl(baseUrl) {
  const url = new URL(baseUrl);
  let path = url.pathname.replace(/\/+$/, "");
  if (!path) {
    path = "/v1";
  }
  if (!path.endsWith("/messages")) {
    path = `${path}/messages`;
  }
  url.pathname = path;
  return url.toString();
}
function buildGeminiUrl(baseUrl, model) {
  const url = new URL(baseUrl);
  const cleanModel = model.replace(/^models\//, "");
  let path = url.pathname.replace(/\/+$/, "");
  if (path.includes(":streamGenerateContent")) {} else {
    if (!path) {
      path = "/v1beta";
    }
    if (!path.endsWith("/models")) {
      path = `${path}/models`;
    }
    path = `${path}/${encodeURIComponent(cleanModel)}:streamGenerateContent`;
  }
  url.pathname = path;
  url.searchParams.set("alt", "sse");
  return url.toString();
}

// src/protocols/sse.ts
async function* parseSse(stream) {
  const decoder = new TextDecoder;
  let buffer = "";
  const emit = (block) => {
    let event = "";
    const dataLines = [];
    for (const rawLine of block.split(/\r?\n/)) {
      if (!rawLine || rawLine.startsWith(":")) {
        continue;
      }
      const colon = rawLine.indexOf(":");
      const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
      let value = colon === -1 ? "" : rawLine.slice(colon + 1);
      if (value.startsWith(" ")) {
        value = value.slice(1);
      }
      if (field === "event") {
        event = value;
      } else if (field === "data") {
        dataLines.push(value);
      }
    }
    return dataLines.length > 0 ? { event, data: dataLines.join(`
`) } : null;
  };
  for await (const chunk2 of stream) {
    buffer += decoder.decode(chunk2, { stream: true });
    while (true) {
      const match = /\r?\n\r?\n/.exec(buffer);
      if (!match || match.index === undefined) {
        break;
      }
      const block = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const parsed = emit(block);
      if (parsed) {
        yield parsed;
      }
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    const parsed = emit(buffer.trim());
    if (parsed) {
      yield parsed;
    }
  }
}

// src/protocols/timing.ts
var numberOrNull = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
function usageTotalsFromOpenAI(raw) {
  if (!raw) {
    return blankUsage();
  }
  const prompt = numberOrNull(raw.prompt_tokens);
  const completion = numberOrNull(raw.completion_tokens);
  const details = raw.prompt_tokens_details;
  const cached = details && typeof details === "object" ? numberOrNull(details.cached_tokens) : null;
  const uncached = prompt !== null && cached !== null ? Math.max(0, prompt - cached) : prompt;
  return {
    inputTokens: prompt,
    inputTokensUncached: uncached,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: completion,
    cacheHitRate: prompt && cached !== null ? cached / prompt : cached === 0 ? 0 : null,
    rawUsage: raw
  };
}
function usageTotalsFromAnthropic(raw) {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.input_tokens);
  const cacheRead = numberOrNull(raw.cache_read_input_tokens);
  const cacheWrite = numberOrNull(raw.cache_creation_input_tokens);
  const output = numberOrNull(raw.output_tokens);
  const total = input !== null || cacheRead !== null || cacheWrite !== null ? (input ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0) : null;
  return {
    inputTokens: total,
    inputTokensUncached: input,
    cacheReadInputTokens: cacheRead,
    cacheWriteInputTokens: cacheWrite,
    outputTokens: output,
    cacheHitRate: total && cacheRead !== null ? cacheRead / total : cacheRead === 0 ? 0 : null,
    rawUsage: raw
  };
}
function usageTotalsFromResponses(raw) {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.input_tokens);
  const output = numberOrNull(raw.output_tokens);
  const details = raw.input_tokens_details;
  const cached = details && typeof details === "object" ? numberOrNull(details.cached_tokens) : null;
  return {
    inputTokens: input,
    inputTokensUncached: input !== null && cached !== null ? Math.max(0, input - cached) : input,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: output,
    cacheHitRate: input && cached !== null ? cached / input : cached === 0 ? 0 : null,
    rawUsage: raw
  };
}
function usageTotalsFromGemini(raw) {
  if (!raw) {
    return blankUsage();
  }
  const input = numberOrNull(raw.promptTokenCount);
  const output = numberOrNull(raw.candidatesTokenCount);
  const cached = numberOrNull(raw.cachedContentTokenCount);
  return {
    inputTokens: input,
    inputTokensUncached: input !== null && cached !== null ? Math.max(0, input - cached) : input,
    cacheReadInputTokens: cached,
    cacheWriteInputTokens: null,
    outputTokens: output,
    cacheHitRate: input && cached !== null ? cached / input : cached === 0 ? 0 : null,
    rawUsage: raw
  };
}
function blankUsage() {
  return {
    inputTokens: null,
    inputTokensUncached: null,
    cacheReadInputTokens: null,
    cacheWriteInputTokens: null,
    outputTokens: null,
    cacheHitRate: null,
    rawUsage: null
  };
}

class InvocationTimer {
  start = performance.now();
  ttfbAt = null;
  firstAnyAt = null;
  firstAnswerAt = null;
  firstReasoningAt = null;
  lastContentAt = null;
  headersReceived() {
    if (this.ttfbAt === null) {
      this.ttfbAt = performance.now();
    }
  }
  answerToken() {
    const now = performance.now();
    if (this.firstAnyAt === null)
      this.firstAnyAt = now;
    if (this.firstAnswerAt === null)
      this.firstAnswerAt = now;
    this.lastContentAt = now;
  }
  reasoningToken() {
    const now = performance.now();
    if (this.firstAnyAt === null)
      this.firstAnyAt = now;
    if (this.firstReasoningAt === null)
      this.firstReasoningAt = now;
    this.lastContentAt = now;
  }
  finish(options) {
    const end = performance.now();
    const totalMs = roundMs(end - this.start);
    const firstAnyMs = this.firstAnyAt === null ? null : this.firstAnyAt - this.start;
    const firstAnswerMs = this.firstAnswerAt === null ? null : this.firstAnswerAt - this.start;
    const firstReasoningMs = this.firstReasoningAt === null ? null : this.firstReasoningAt - this.start;
    const outputTokens = options.usage.outputTokens;
    const tpotMs = firstAnyMs !== null && this.lastContentAt !== null && outputTokens !== null && outputTokens > 1 ? roundMs((this.lastContentAt - (this.firstAnyAt ?? this.start)) / (outputTokens - 1)) : null;
    const outputTokensPerSecond = firstAnyMs !== null && this.lastContentAt !== null && outputTokens !== null && this.lastContentAt > (this.firstAnyAt ?? this.start) ? outputTokens / ((this.lastContentAt - (this.firstAnyAt ?? this.start)) / 1000) : null;
    return {
      httpStatus: options.httpStatus,
      totalMs,
      ttfbMs: this.ttfbAt === null ? null : roundMs(this.ttfbAt - this.start),
      ttftMs: firstAnyMs === null ? null : roundMs(firstAnyMs),
      ttftAnswerMs: firstAnswerMs === null ? null : roundMs(firstAnswerMs),
      ttftReasoningMs: firstReasoningMs === null ? null : roundMs(firstReasoningMs),
      tpotMs,
      outputTokensPerSecond,
      streamed: options.streamed,
      finishReason: options.finishReason ?? null,
      responseModel: options.responseModel ?? null,
      rawUsage: options.usage.rawUsage,
      inputTokens: options.usage.inputTokens,
      inputTokensUncached: options.usage.inputTokensUncached,
      cacheReadInputTokens: options.usage.cacheReadInputTokens,
      cacheWriteInputTokens: options.usage.cacheWriteInputTokens,
      outputTokens,
      cacheHitRate: options.usage.cacheHitRate
    };
  }
}
function roundMs(value) {
  return Math.round(value * 100) / 100;
}

// src/protocols/anthropic-messages.ts
function toUserContent(input) {
  const hasMedia = input.parts.some((part) => part.type !== "text");
  if (!hasMedia) {
    return input.parts.filter((part) => part.type === "text").map((part) => part.text ?? "").join(`
`);
  }
  return input.parts.map((part) => {
    if (part.type === "text") {
      return { type: "text", text: part.text ?? "" };
    }
    if (part.type === "image") {
      return {
        type: "image",
        source: {
          type: "base64",
          media_type: part.mimeType ?? "image/png",
          data: part.dataBase64 ?? ""
        }
      };
    }
    throw new ServiceError("invalid_input", "This protocol cannot submit audio or video input.");
  });
}
function textFromBlocks(blocks) {
  if (!Array.isArray(blocks))
    return "";
  return blocks.map((block) => {
    if (block && typeof block === "object") {
      const item = block;
      if (item.type === "text" && typeof item.text === "string")
        return item.text;
    }
    return "";
  }).join("");
}
function mergeUsage(original, usage) {
  if (!original && !usage)
    return null;
  return { ...original ?? {}, ...usage ?? {} };
}
function errorFromEvent(errorValue) {
  const record = errorValue && typeof errorValue === "object" ? errorValue : {};
  const message = String(record.message ?? "upstream error");
  let kind = "http_bad_request";
  if (record.type === "overloaded_error")
    kind = "http_server";
  if (record.type === "rate_limit_error")
    kind = "http_rate_limit";
  return new ServiceError(kind, sanitizeMessage(message));
}
var anthropicMessagesAdapter = {
  capabilities: {
    id: "anthropic-messages",
    displayName: "Anthropic Messages",
    description: "Messages 接口，支持文本和图片，支持显式缓存标记。",
    modalities: ["image"],
    supportsStreaming: true,
    cacheMode: "explicit"
  },
  async invoke(input, target, apiKey, policy) {
    const timer = new InvocationTimer;
    const systemBlocks = [];
    if (input.system) {
      systemBlocks.push({ type: "text", text: input.system });
    }
    if (input.cacheablePrefix) {
      systemBlocks.push({
        type: "text",
        text: input.cacheablePrefix,
        cache_control: { type: "ephemeral" }
      });
    }
    const body = {
      model: target.model,
      max_tokens: input.maxOutputTokens,
      stream: true,
      messages: [{ role: "user", content: toUserContent(input) }]
    };
    if (systemBlocks.length > 0) {
      body.system = systemBlocks;
    }
    const response = await openHttpStream({
      url: buildAnthropicUrl(target.baseUrl),
      method: "POST",
      body: JSON.stringify(body),
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      policy
    });
    timer.headersReceived();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await failFromResponse(response);
    }
    if (!looksLikeSse(response.headers)) {
      const raw = await readTextLimited(response.stream, 2 * 1024 * 1024);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new ServiceError("protocol", "The target returned a non-JSON response.");
      }
      if (parsed.type === "error") {
        throw errorFromEvent(parsed.error);
      }
      const usageRaw2 = parsed.usage ?? null;
      return {
        answerText: textFromBlocks(parsed.content),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage: usageTotalsFromAnthropic(usageRaw2),
          finishReason: typeof parsed.stop_reason === "string" ? parsed.stop_reason : null,
          responseModel: typeof parsed.model === "string" ? parsed.model : null
        })
      };
    }
    let usageRaw = null;
    let responseModel = null;
    let finishReason = null;
    let answer = "";
    let sawContent = false;
    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim())
        continue;
      const chunk2 = parseDataJson(event.data);
      const type = typeof chunk2.type === "string" ? chunk2.type : event.event;
      if (type === "error") {
        throw errorFromEvent(chunk2.error);
      }
      if (type === "message_start") {
        const message = chunk2.message;
        if (message?.usage) {
          usageRaw = mergeUsage(usageRaw, message.usage);
        }
        if (typeof message?.model === "string") {
          responseModel = message.model;
        }
        continue;
      }
      if (type === "content_block_start") {
        const block = chunk2.content_block;
        if (block?.type === "text" && typeof block.text === "string" && block.text.length > 0) {
          timer.answerToken();
          answer += block.text;
          sawContent = true;
        }
        if (block?.type === "thinking" && typeof block.thinking === "string" && block.thinking.length > 0) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === "content_block_delta") {
        const delta = chunk2.delta;
        if (delta?.type === "text_delta" && typeof delta.text === "string" && delta.text.length > 0) {
          timer.answerToken();
          answer += delta.text;
          sawContent = true;
        } else if ((delta?.type === "thinking_delta" || delta?.type === "reasoning_delta") && typeof delta.thinking === "string" && delta.thinking.length > 0) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === "message_delta") {
        if (chunk2.usage) {
          usageRaw = mergeUsage(usageRaw, chunk2.usage);
        }
        const delta = chunk2.delta;
        if (typeof delta?.stop_reason === "string") {
          finishReason = delta.stop_reason;
        }
        continue;
      }
      if (type === "message_stop") {
        break;
      }
    }
    if (!sawContent && !finishReason) {
      throw new ServiceError("protocol", "The target did not return a model response.");
    }
    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromAnthropic(usageRaw),
        finishReason,
        responseModel
      })
    };
  }
};

// src/protocols/gemini-generate-content.ts
function toParts(input) {
  return input.parts.map((part) => {
    if (part.type === "text") {
      return { text: part.text ?? "" };
    }
    return {
      inlineData: {
        mimeType: part.mimeType ?? (part.type === "image" ? "image/png" : part.type === "audio" ? "audio/wav" : "video/mp4"),
        data: part.dataBase64 ?? ""
      }
    };
  });
}
function extractParts(chunk2) {
  const candidates = chunk2.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return { answer: "", reasoning: false };
  }
  const candidate = candidates[0];
  const content = candidate.content;
  const parts = content?.parts;
  if (!Array.isArray(parts)) {
    return { answer: "", reasoning: false };
  }
  let answer = "";
  let reasoning = false;
  for (const part of parts) {
    if (part && typeof part === "object") {
      const entry = part;
      if (entry.thought === true) {
        reasoning = true;
      } else if (typeof entry.text === "string") {
        answer += entry.text;
      }
    }
  }
  return { answer, reasoning };
}
var geminiGenerateContentAdapter = {
  capabilities: {
    id: "gemini-generate-content",
    displayName: "Gemini 原生 generateContent",
    description: "Gemini 原生接口，支持文本、图片、音频和视频输入。",
    modalities: ["image", "audio", "video"],
    supportsStreaming: true,
    cacheMode: "observable"
  },
  async invoke(input, target, apiKey, policy) {
    const timer = new InvocationTimer;
    const body = {
      contents: [{ role: "user", parts: toParts(input) }],
      generationConfig: { maxOutputTokens: input.maxOutputTokens }
    };
    const system = [input.system, input.cacheablePrefix].filter(Boolean).join(`

`);
    if (system) {
      body.systemInstruction = { parts: [{ text: system }] };
    }
    const response = await openHttpStream({
      url: buildGeminiUrl(target.baseUrl, target.model),
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-goog-api-key": apiKey },
      policy
    });
    timer.headersReceived();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await failFromResponse(response);
    }
    if (!looksLikeSse(response.headers)) {
      const raw = await readTextLimited(response.stream, 2 * 1024 * 1024);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new ServiceError("protocol", "The target returned a non-JSON response.");
      }
      if (parsed.error) {
        const errorValue = parsed.error;
        throw new ServiceError("http_bad_request", sanitizeMessage(String(errorValue.message ?? "upstream error")));
      }
      const extracted = extractParts(parsed);
      const usage = usageTotalsFromGemini(parsed.usageMetadata);
      return {
        answerText: extracted.answer,
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage,
          finishReason: Array.isArray(parsed.candidates) && parsed.candidates[0] ? String(parsed.candidates[0].finishReason ?? "") || null : null,
          responseModel: typeof parsed.modelVersion === "string" ? parsed.modelVersion : null
        })
      };
    }
    let answer = "";
    let usageRaw;
    let finishReason = null;
    let responseModel = null;
    let sawContent = false;
    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim())
        continue;
      const chunk2 = parseDataJson(event.data);
      if (chunk2.error) {
        const err = chunk2.error;
        throw new ServiceError("http_bad_request", sanitizeMessage(String(err.message ?? "upstream error")));
      }
      if (chunk2.usageMetadata && typeof chunk2.usageMetadata === "object") {
        usageRaw = chunk2.usageMetadata;
      }
      if (typeof chunk2.modelVersion === "string") {
        responseModel = chunk2.modelVersion;
      }
      const candidates = chunk2.candidates;
      if (Array.isArray(candidates) && candidates[0] && typeof candidates[0] === "object") {
        const candidate = candidates[0];
        if (typeof candidate.finishReason === "string") {
          finishReason = candidate.finishReason;
        }
      }
      const extracted = extractParts(chunk2);
      if (extracted.reasoning) {
        timer.reasoningToken();
        sawContent = true;
      }
      if (extracted.answer) {
        timer.answerToken();
        answer += extracted.answer;
        sawContent = true;
      }
    }
    if (!sawContent && !finishReason) {
      throw new ServiceError("protocol", "The target did not return a model response.");
    }
    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromGemini(usageRaw),
        finishReason,
        responseModel
      })
    };
  }
};

// src/protocols/openai-chat.ts
function audioFormat(mimeType) {
  if (mimeType === "audio/wav" || mimeType === "audio/x-wav")
    return "wav";
  if (mimeType === "audio/mpeg" || mimeType === "audio/mp3")
    return "mp3";
  throw new ServiceError("invalid_input", "The audio test format is not supported by this protocol.");
}
function messageContent(input) {
  const hasMedia = input.parts.some((part) => part.type !== "text");
  if (!hasMedia) {
    return input.parts.filter((part) => part.type === "text").map((part) => part.text ?? "").join(`
`);
  }
  return input.parts.map((part) => {
    if (part.type === "text") {
      return { type: "text", text: part.text ?? "" };
    }
    if (part.type === "image") {
      return {
        type: "image_url",
        image_url: { url: `data:${part.mimeType ?? "image/png"};base64,${part.dataBase64 ?? ""}` }
      };
    }
    if (part.type === "audio") {
      return {
        type: "input_audio",
        input_audio: { data: part.dataBase64 ?? "", format: audioFormat(part.mimeType) }
      };
    }
    throw new ServiceError("invalid_input", "This protocol cannot submit video input.");
  });
}
function messageText(content) {
  if (typeof content === "string")
    return content;
  if (!Array.isArray(content))
    return "";
  return content.map((item) => {
    if (typeof item === "string")
      return item;
    if (item && typeof item === "object") {
      const entry = item;
      if (entry.type === "text" || entry.type === "output_text")
        return String(entry.text ?? "");
    }
    return "";
  }).join("");
}
var openAIChatAdapter = {
  capabilities: {
    id: "openai-chat",
    displayName: "OpenAI 兼容 Chat Completions",
    description: "Chat Completions 接口，支持文本、图片和音频输入。",
    modalities: ["image", "audio"],
    supportsStreaming: true,
    cacheMode: "auto"
  },
  async invoke(input, target, apiKey, policy) {
    const timer = new InvocationTimer;
    const system = [input.system, input.cacheablePrefix].filter(Boolean).join(`

`);
    const messages = [];
    if (system) {
      messages.push({ role: "system", content: system });
    }
    messages.push({ role: "user", content: messageContent(input) });
    const body = JSON.stringify({
      model: target.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: input.maxOutputTokens
    });
    const response = await openHttpStream({
      url: buildOpenAIChatUrl(target.baseUrl),
      method: "POST",
      body,
      headers: { authorization: `Bearer ${apiKey}` },
      policy
    });
    timer.headersReceived();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await failFromResponse(response);
    }
    if (!looksLikeSse(response.headers)) {
      const raw = await readTextLimited(response.stream, 2 * 1024 * 1024);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new ServiceError("protocol", "The target returned a non-JSON response.");
      }
      if (parsed.error) {
        const message2 = typeof parsed.error === "string" ? parsed.error : String(parsed.error?.message ?? "upstream error");
        throw new ServiceError("http_bad_request", sanitizeMessage(message2));
      }
      const choices = parsed.choices;
      const choice = choices?.[0];
      const message = choice?.message;
      const usage = usageTotalsFromOpenAI(parsed.usage);
      return {
        answerText: messageText(message?.content),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage,
          finishReason: choice?.finish_reason,
          responseModel: typeof parsed.model === "string" ? parsed.model : null
        })
      };
    }
    let answer = "";
    let usageRaw;
    let finishReason = null;
    let responseModel = null;
    let streamedContent = false;
    for await (const event of parseSse(response.stream)) {
      if (event.data.trim() === "[DONE]") {
        break;
      }
      const chunk2 = parseDataJson(event.data);
      if (chunk2.error) {
        const message = typeof chunk2.error === "string" ? chunk2.error : String(chunk2.error?.message ?? "upstream error");
        throw new ServiceError("http_bad_request", sanitizeMessage(message));
      }
      if (chunk2.usage && typeof chunk2.usage === "object") {
        usageRaw = chunk2.usage;
      }
      if (typeof chunk2.model === "string") {
        responseModel = chunk2.model;
      }
      const choices = chunk2.choices;
      const choice = choices?.[0];
      if (!choice)
        continue;
      if (typeof choice.finish_reason === "string") {
        finishReason = choice.finish_reason;
      }
      const delta = choice.delta;
      if (!delta)
        continue;
      const reasoning = typeof delta.reasoning_content === "string" ? delta.reasoning_content : typeof delta.reasoning === "string" ? delta.reasoning : "";
      if (reasoning) {
        timer.reasoningToken();
        streamedContent = true;
      }
      const answerPiece = messageText(delta.content);
      if (answerPiece) {
        timer.answerToken();
        answer += answerPiece;
        streamedContent = true;
      }
    }
    if (!streamedContent && !finishReason) {
      throw new ServiceError("protocol", "The target did not return a model response.");
    }
    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromOpenAI(usageRaw),
        finishReason,
        responseModel
      })
    };
  }
};

// src/protocols/openai-responses.ts
function buildInput(input) {
  const hasMedia = input.parts.some((part) => part.type !== "text");
  if (!hasMedia) {
    return [
      {
        role: "user",
        content: input.parts.filter((part) => part.type === "text").map((part) => ({ type: "input_text", text: part.text ?? "" }))
      }
    ];
  }
  return [
    {
      role: "user",
      content: input.parts.map((part) => {
        if (part.type === "text") {
          return { type: "input_text", text: part.text ?? "" };
        }
        if (part.type === "image") {
          return {
            type: "input_image",
            image_url: `data:${part.mimeType ?? "image/png"};base64,${part.dataBase64 ?? ""}`
          };
        }
        throw new ServiceError("invalid_input", "This protocol cannot submit audio or video input.");
      })
    }
  ];
}
function responseText(response) {
  const output = response.output;
  if (!Array.isArray(output))
    return "";
  let text = "";
  for (const item of output) {
    if (!item || typeof item !== "object")
      continue;
    const message = item;
    const content = message.content;
    if (!Array.isArray(content))
      continue;
    for (const part of content) {
      if (!part || typeof part !== "object")
        continue;
      const block = part;
      if ((block.type === "output_text" || block.type === "text") && typeof block.text === "string") {
        text += block.text;
      }
    }
  }
  return text;
}
var openAIResponsesAdapter = {
  capabilities: {
    id: "openai-responses",
    displayName: "OpenAI Responses",
    description: "Responses 接口，支持文本和图片输入。",
    modalities: ["image"],
    supportsStreaming: true,
    cacheMode: "auto"
  },
  async invoke(input, target, apiKey, policy) {
    const timer = new InvocationTimer;
    const body = {
      model: target.model,
      input: buildInput(input),
      stream: true,
      max_output_tokens: input.maxOutputTokens
    };
    const instructions = [input.system, input.cacheablePrefix].filter(Boolean).join(`

`);
    if (instructions) {
      body.instructions = instructions;
    }
    const response = await openHttpStream({
      url: buildResponsesUrl(target.baseUrl),
      method: "POST",
      body: JSON.stringify(body),
      headers: { authorization: `Bearer ${apiKey}` },
      policy
    });
    timer.headersReceived();
    if (response.statusCode < 200 || response.statusCode >= 300) {
      await failFromResponse(response);
    }
    if (!looksLikeSse(response.headers)) {
      const raw = await readTextLimited(response.stream, 2 * 1024 * 1024);
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new ServiceError("protocol", "The target returned a non-JSON response.");
      }
      if (parsed.error) {
        const err = parsed.error;
        throw new ServiceError("http_bad_request", sanitizeMessage(String(err.message ?? "upstream error")));
      }
      return {
        answerText: responseText(parsed),
        metrics: timer.finish({
          httpStatus: response.statusCode,
          streamed: false,
          usage: usageTotalsFromResponses(parsed.usage),
          finishReason: typeof parsed.status === "string" ? parsed.status : null,
          responseModel: typeof parsed.model === "string" ? parsed.model : null
        })
      };
    }
    let answer = "";
    let usageRaw;
    let finishReason = null;
    let responseModel = null;
    let sawContent = false;
    let terminal = false;
    for await (const event of parseSse(response.stream)) {
      if (!event.data.trim())
        continue;
      const chunk2 = parseDataJson(event.data);
      const type = typeof chunk2.type === "string" ? chunk2.type : event.event;
      if (type === "response.output_text.delta") {
        if (typeof chunk2.delta === "string" && chunk2.delta) {
          timer.answerToken();
          answer += chunk2.delta;
          sawContent = true;
        }
        continue;
      }
      if (type.includes("reasoning") && type.endsWith(".delta")) {
        if (typeof chunk2.delta === "string" && chunk2.delta) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === "response.completed" || type === "response.incomplete") {
        const result = chunk2.response;
        if (result) {
          if (!answer)
            answer = responseText(result);
          if (result.usage)
            usageRaw = result.usage;
          if (typeof result.model === "string")
            responseModel = result.model;
          if (typeof result.status === "string")
            finishReason = result.status;
        }
        terminal = true;
        break;
      }
      if (type === "response.failed" || type === "error") {
        const responseValue = chunk2.response;
        const errorValue = responseValue?.error ?? chunk2.error;
        throw new ServiceError("http_server", sanitizeMessage(String(errorValue?.message ?? "upstream error")));
      }
    }
    if (!sawContent && !terminal) {
      throw new ServiceError("protocol", "The target did not return a model response.");
    }
    return {
      answerText: answer,
      metrics: timer.finish({
        httpStatus: response.statusCode,
        streamed: true,
        usage: usageTotalsFromResponses(usageRaw),
        finishReason,
        responseModel
      })
    };
  }
};

// src/protocols/index.ts
var ADAPTERS = {
  "openai-chat": openAIChatAdapter,
  "openai-responses": openAIResponsesAdapter,
  "anthropic-messages": anthropicMessagesAdapter,
  "gemini-generate-content": geminiGenerateContentAdapter
};
var PROTOCOL_CAPABILITIES = Object.values(ADAPTERS).map((adapter) => adapter.capabilities);
function getAdapter(protocol) {
  return ADAPTERS[protocol];
}

// src/core/runner.ts
function preview(text, length = 200) {
  const collapsed = text.replace(/\s+/g, " ").trim();
  return collapsed.length > length ? `${collapsed.slice(0, length)}…` : collapsed;
}
function capabilityForFailure(step, error) {
  if (!step.scenario.startsWith("modality.")) {
    return;
  }
  if (error.kind === "unsupported_input" || error.kind === "http_bad_request" && looksLikeUnsupportedInput(error.httpStatus ?? 400, error.message)) {
    return {
      status: "rejected",
      reason: "The service explicitly reported that this input type is not supported."
    };
  }
  return {
    status: "inconclusive",
    reason: "The request did not produce enough evidence to determine this input capability."
  };
}
function evaluateInvocation(step, material, invocation, startedAt, finishedAt = new Date().toISOString()) {
  const passed = material.check ? material.check(invocation.answerText) : null;
  let capability;
  if (material.capability) {
    capability = passed ? {
      status: "supported",
      reason: "The request was accepted and the deterministic content check passed."
    } : {
      status: "inconclusive",
      reason: "The request was accepted but the deterministic content check did not pass."
    };
  }
  return {
    status: "completed",
    startedAt,
    finishedAt,
    metrics: invocation.metrics,
    ...material.check ? {
      check: {
        passed,
        ...material.expected !== undefined ? { expected: material.expected } : {},
        observed: preview(invocation.answerText),
        method: material.checkMethod
      }
    } : {},
    ...capability ? { capability } : {},
    answerPreview: preview(invocation.answerText)
  };
}
function evaluateFailure(step, error, startedAt, finishedAt = new Date().toISOString()) {
  const capability = capabilityForFailure(step, error);
  return {
    status: error.kind === "timeout" ? "timeout" : "failed",
    startedAt,
    finishedAt,
    error: {
      kind: error.kind,
      message: error.message,
      ...error.httpStatus !== undefined ? { httpStatus: error.httpStatus } : {}
    },
    ...capability ? { capability } : {}
  };
}
function shouldAbortAfterStep(step, result) {
  return step.ordinal === 1 && (result.status === "failed" || result.status === "timeout");
}

// src/core/types.ts
var PROTOCOL_IDS = [
  "openai-chat",
  "openai-responses",
  "anthropic-messages",
  "gemini-generate-content"
];

// src/online/auth.ts
import { createHmac, timingSafeEqual } from "node:crypto";
var SESSION_COOKIE_NAME = "mst_session";
var SESSION_TTL_SECONDS = 8 * 60 * 60;
function encodePart(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}
function signHs256(payload, secret) {
  const header = encodePart({ alg: "HS256", typ: "JWT" });
  const body = encodePart(payload);
  const signature = createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}
function verifyHs256(token, secret) {
  const parts = token.split(".");
  if (parts.length !== 3)
    return null;
  const [header, body, signature] = parts;
  const expected = createHmac("sha256", secret).update(`${header}.${body}`).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    const decodedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (decodedHeader.alg !== "HS256")
      return null;
    return decoded;
  } catch {
    return null;
  }
}
function nowSeconds(now = new Date) {
  return Math.floor(now.getTime() / 1000);
}
function verifySsoToken(token, secret, now = new Date) {
  const decoded = verifyHs256(token, secret);
  if (!decoded)
    return null;
  if (decoded.iss !== "new-api" || decoded.aud !== "model-service-test" || typeof decoded.sub !== "string" || !/^\d+$/.test(decoded.sub) || typeof decoded.role !== "number" || decoded.status !== 1 || typeof decoded.exp !== "number" || typeof decoded.iat !== "number") {
    return null;
  }
  const nowEpoch = nowSeconds(now);
  if (decoded.exp <= nowEpoch || decoded.iat > nowEpoch + 60)
    return null;
  return { id: decoded.sub, role: decoded.role, status: decoded.status };
}
function issueSessionToken(user, secret, now = new Date, ttlSeconds = SESSION_TTL_SECONDS) {
  const issued = nowSeconds(now);
  const payload = {
    aud: "model-service-test-session",
    sub: user.id,
    role: user.role,
    status: user.status,
    iat: issued,
    exp: issued + ttlSeconds
  };
  return signHs256(payload, secret);
}
function verifySessionToken(token, secret, now = new Date) {
  const decoded = verifyHs256(token, secret);
  if (!decoded)
    return null;
  if (decoded.aud !== "model-service-test-session" || typeof decoded.sub !== "string" || typeof decoded.role !== "number" || decoded.status !== 1 || typeof decoded.exp !== "number") {
    return null;
  }
  if (decoded.exp <= nowSeconds(now))
    return null;
  return { id: decoded.sub, role: decoded.role, status: decoded.status };
}
function parseCookies(header) {
  const cookies = {};
  if (!header)
    return cookies;
  for (const chunk2 of header.split(";")) {
    const separator = chunk2.indexOf("=");
    if (separator === -1)
      continue;
    const key = chunk2.slice(0, separator).trim();
    const value = chunk2.slice(separator + 1).trim();
    if (!key)
      continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}
function buildSessionCookie(token, secure) {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    ...secure ? ["Secure"] : []
  ].join("; ");
}
function clearSessionCookie(secure) {
  return [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
    ...secure ? ["Secure"] : []
  ].join("; ");
}
function isAdmin(user) {
  return user !== null && user.role >= 10;
}

// src/online/runner.ts
import { createHash as createHash2 } from "node:crypto";
function bodyHash(body) {
  return createHash2("sha256").update(body).digest("hex");
}
function nowSeconds2(now) {
  return Math.floor(now.getTime() / 1000);
}
function issueRunnerToken(runId, stepId, body, secret, now = new Date, ttlSeconds = 90) {
  const issued = nowSeconds2(now);
  const payload = {
    iss: "model-service-test",
    aud: "model-service-test-runner",
    sub: `${runId}:${stepId}`,
    jti: createHash2("sha256").update(`${body}:${issued}`).digest("hex").slice(0, 24),
    bodyHash: bodyHash(body),
    iat: issued,
    exp: issued + ttlSeconds
  };
  return signHs256(payload, secret);
}
function clampInt(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed))
    return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}
function parsePorts(value) {
  const raw = value?.split(",").map((part) => Number(part.trim())).filter((port) => Number.isInteger(port) && port > 0 && port < 65536);
  if (!raw || raw.length === 0)
    return [443, 8443, 8080, 8000];
  return [...new Set(raw)];
}
function runnerPolicyFromEnv(env) {
  return {
    allowPrivateNetwork: false,
    allowInsecureHttp: env.MST_RUNNER_ALLOW_HTTP === "1",
    allowedPorts: parsePorts(env.MST_RUNNER_ALLOWED_PORTS),
    timeoutMs: clampInt(env.MST_RUNNER_TIMEOUT_MS, 1e5, 1000, 115000),
    maxResponseBytes: clampInt(env.MST_RUNNER_MAX_RESPONSE_BYTES, 4 * 1024 * 1024, 1024, 6 * 1024 * 1024)
  };
}
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function runnerErrorFromPayload(payload) {
  if (!isRecord(payload)) {
    return new ServiceError("internal", "The runner returned an invalid result.");
  }
  const error = payload.error;
  if (!isRecord(error)) {
    return new ServiceError("internal", "The runner returned an invalid result.");
  }
  const text = typeof error.message === "string" ? error.message : "The runner request failed.";
  const allowed = [
    "invalid_input",
    "blocked_target",
    "insecure_transport",
    "timeout",
    "network",
    "http_auth",
    "http_rate_limit",
    "http_not_found",
    "http_bad_request",
    "http_server",
    "redirect",
    "unsupported_input",
    "protocol",
    "internal"
  ];
  const kind = typeof error.kind === "string" && allowed.includes(error.kind) ? error.kind : "internal";
  return new ServiceError(kind, text, {
    httpStatus: typeof error.httpStatus === "number" ? error.httpStatus : undefined
  });
}

// node_modules/@edgeone/makers-pg/dist/index.js
function a(r, e) {
  return { message: String(r), code: e || undefined };
}
function _(r, e) {
  return { data: null, error: a(r, e) };
}
function m(r) {
  return r === null ? "null" : typeof r == "boolean" ? r ? "true" : "false" : String(r);
}
function E(r) {
  return String(r).replace(/%/g, "*");
}
function T(r) {
  let e = String(r).trim().replace(/\/+$/, "");
  return e = e.replace(/\/rest\/v1$/i, "").replace(/\/+$/, ""), e;
}
function b(r, e, t = {}) {
  if (!r)
    throw new Error("createClient(url, key) requires a Database URL");
  if (!e)
    throw new Error("createClient(url, key) requires a Publishable Key or Secret");
  return new p(T(r), String(e), t);
}
var p = class {
  constructor(e, t, i) {
    this.url = e, this.key = t, this.headers = { ...i.headers || {} };
  }
  from(e) {
    let t = String(e || "");
    return !t || t.includes(".") || t === "private" || t === "auth" ? f.failed(this, a("from() only queries public", "RESOURCE_NOT_EXPOSED")) : new f(this, t);
  }
  async rpc(e, t = {}) {
    let i = String(e || "");
    return !i || i.includes(".") ? _("rpc() only calls public functions", "RESOURCE_NOT_EXPOSED") : this.request("POST", `/rest/v1/rpc/${encodeURIComponent(i)}`, { body: t });
  }
  async accessToken({ sub: e, role: t = "authenticated", expires_in: i = 3600 } = {}) {
    if (!e)
      return { access_token: null, error: a("sub required", "INVALID_CLAIM") };
    if (t !== "authenticated")
      return { access_token: null, error: a("role only allows authenticated", "INVALID_ROLE") };
    let l = await this.request("POST", "/mint/v1/token", { body: { sub: e, ttl_seconds: i }, raw: true });
    if (l.error)
      return { access_token: null, error: l.error };
    let s = l.data?.access_token ?? null;
    return s ? { access_token: s, error: null } : { access_token: null, error: a("access_token missing", "TOKEN_MINT_FAILED") };
  }
  async request(e, t, { query: i, body: l, extraHeaders: s, want: c, raw: S } = {}) {
    let y = i && [...i.entries()].length ? `?${i}` : "", A = `${this.url}${t}${y}`, g = { apikey: this.key, Authorization: this.headers.Authorization || `Bearer ${this.key}`, Accept: "application/json", ...this.headers, ...s };
    l !== undefined && (g["Content-Type"] = "application/json");
    let o;
    try {
      o = await fetch(A, { method: e, headers: g, body: l === undefined ? undefined : JSON.stringify(l) });
    } catch (u) {
      return _(u instanceof Error ? u.message : String(u), "DATABASE_UNAVAILABLE");
    }
    let d = await o.text(), n = null;
    if (d)
      try {
        n = JSON.parse(d);
      } catch {
        n = { message: d };
      }
    if (!o.ok) {
      let u = n && typeof n == "object" ? a(n.message || n.error || o.statusText, n.code) : a(o.statusText, undefined);
      return u.code || (o.status === 401 ? u.code = "API_KEY_INVALID" : o.status === 403 ? u.code = "DATABASE_PERMISSION_DENIED" : o.status === 404 ? u.code = "RESOURCE_NOT_EXPOSED" : o.status === 429 ? u.code = "RATE_LIMIT_EXCEEDED" : o.status === 503 && (u.code = "DATABASE_UNAVAILABLE")), { data: null, error: u };
    }
    if (S)
      return { data: n, error: null };
    let h = n == null ? [] : Array.isArray(n) ? n : [n];
    return c === "single" ? h.length === 0 || h.length > 1 ? _("JSON object requested, multiple (or no) rows returned", "PGRST116") : { data: h[0], error: null } : c === "maybeSingle" ? h.length === 0 ? { data: null, error: null } : h.length > 1 ? _("JSON object requested, multiple (or no) rows returned", "PGRST116") : { data: h[0], error: null } : { data: h, error: null };
  }
};
var f = class r {
  static failed(e, t) {
    let i = new r(e, "");
    return i._failed = t, i;
  }
  constructor(e, t) {
    this._client = e, this._table = t, this._method = "GET", this._body = undefined, this._filters = [], this._orders = [], this._columns = "*", this._limit = undefined, this._range = undefined, this._want = "many", this._prefer = [], this._onConflict = undefined, this._selectCalled = false, this._failed = null, this._promise = null;
  }
  select(e) {
    return this._selectCalled = true, e != null && String(e).trim() && (this._columns = String(e)), this._method === "GET" ? this._method = "GET" : this._prefer.push("return=representation"), this;
  }
  insert(e) {
    return this._method = "POST", this._body = e, this;
  }
  upsert(e) {
    return this._method = "POST", this._body = e, this._prefer.push("resolution=merge-duplicates", "return=representation"), this._selectCalled = true, this;
  }
  update(e) {
    return this._method = "PATCH", this._body = e, this;
  }
  delete() {
    return this._method = "DELETE", this;
  }
  eq(e, t) {
    return this._filters.push([e, "eq", t]), this;
  }
  neq(e, t) {
    return this._filters.push([e, "neq", t]), this;
  }
  gt(e, t) {
    return this._filters.push([e, "gt", t]), this;
  }
  gte(e, t) {
    return this._filters.push([e, "gte", t]), this;
  }
  lt(e, t) {
    return this._filters.push([e, "lt", t]), this;
  }
  lte(e, t) {
    return this._filters.push([e, "lte", t]), this;
  }
  like(e, t) {
    return this._filters.push([e, "like", E(t)]), this;
  }
  ilike(e, t) {
    return this._filters.push([e, "ilike", E(t)]), this;
  }
  is(e, t) {
    return this._filters.push([e, "is", t]), this;
  }
  in(e, t) {
    return this._filters.push([e, "in", t]), this;
  }
  order(e, { ascending: t = true } = {}) {
    return this._orders.push(`${e}.${t ? "asc" : "desc"}`), this;
  }
  limit(e) {
    return this._limit = e, this;
  }
  range(e, t) {
    return this._range = [e, t], this;
  }
  single() {
    return this._want = "single", this;
  }
  maybeSingle() {
    return this._want = "maybeSingle", this;
  }
  then(e, t) {
    return this._run().then(e, t);
  }
  _run() {
    return this._promise || (this._promise = this._execute()), this._promise;
  }
  async _execute() {
    if (this._failed)
      return { data: null, error: this._failed };
    if ((this._method === "PATCH" || this._method === "DELETE") && this._filters.length === 0)
      return _(this._method === "PATCH" ? "update() requires a filter" : "delete() requires a filter", "FILTER_REQUIRED");
    let e = new URLSearchParams;
    (this._method === "GET" || this._selectCalled) && e.set("select", this._columns);
    for (let [i, l, s] of this._filters)
      if (l === "in") {
        let c = (Array.isArray(s) ? s : []).map(m).join(",");
        e.append(i, `in.(${c})`);
      } else if (l === "is") {
        let c = s === null ? "null" : s === true ? "true" : s === false ? "false" : String(s);
        e.append(i, `is.${c}`);
      } else
        e.append(i, `${l}.${m(s)}`);
    this._orders.length && e.set("order", this._orders.join(",")), this._limit != null && e.set("limit", String(this._limit)), this._range && (e.set("offset", String(this._range[0])), e.set("limit", String(this._range[1] - this._range[0] + 1))), this._onConflict && e.set("on_conflict", this._onConflict);
    let t = {};
    return this._prefer.length && (t.Prefer = [...new Set(this._prefer)].join(",")), this._client.request(this._method, `/rest/v1/${this._table}`, { query: e, body: this._body, extraHeaders: t, want: this._want });
  }
};

// src/online/store.ts
class OnlineStoreError extends Error {
  code;
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
function isActive(run, now, activeMinutes) {
  if (!["pending", "running"].includes(run.status))
    return false;
  const updated = new Date(run.updatedAt).getTime();
  return Number.isFinite(updated) && now.getTime() - updated <= activeMinutes * 60000;
}

class MemoryOnlineStore {
  runs = new Map;
  capabilities = new Map;
  async createRun(ownerId, run, limits) {
    const now = new Date;
    const runs = [...this.runs.values()];
    const activeOwn = runs.filter((item) => item.ownerId === ownerId && isActive(item.run, now, limits.activeMinutes)).length;
    if (activeOwn >= limits.maxActiveRuns) {
      throw new OnlineStoreError("active_limit", "已有未完成的测试，请先继续或取消它。");
    }
    const dailyOwn = runs.filter((item) => {
      if (item.ownerId !== ownerId)
        return false;
      const created = new Date(item.run.createdAt).getTime();
      return now.getTime() - created <= 24 * 60 * 60 * 1000;
    }).length;
    if (dailyOwn >= limits.dailyRunLimit) {
      throw new OnlineStoreError("daily_limit", "今天的测试额度已用完。");
    }
    const globalActive = runs.filter((item) => isActive(item.run, now, limits.activeMinutes)).length;
    if (globalActive >= limits.maxGlobalActive) {
      throw new OnlineStoreError("global_limit", "当前测试人数较多，请稍后再试。");
    }
    this.runs.set(run.id, { ownerId, run: structuredClone(run), version: 1 });
  }
  async getRun(ownerId, id) {
    const found = this.runs.get(id);
    if (!found || found.ownerId !== ownerId)
      return null;
    return { run: structuredClone(found.run), version: found.version };
  }
  async listRuns(ownerId) {
    return [...this.runs.values()].filter((item) => item.ownerId === ownerId).sort((left, right) => right.run.createdAt.localeCompare(left.run.createdAt)).slice(0, 100).map((item) => ({ run: structuredClone(item.run), version: item.version }));
  }
  async saveRun(ownerId, run, expectedVersion) {
    const found = this.runs.get(run.id);
    if (!found || found.ownerId !== ownerId) {
      throw new OnlineStoreError("not_found", "找不到这次测试。");
    }
    if (found.version !== expectedVersion) {
      throw new OnlineStoreError("conflict", "这个测试已经被另一个请求更新，请刷新后再试。");
    }
    found.run = structuredClone(run);
    found.version += 1;
    return found.version;
  }
  async deleteRun(ownerId, id) {
    const found = this.runs.get(id);
    if (!found || found.ownerId !== ownerId)
      return false;
    return this.runs.delete(id);
  }
  async listCapabilities() {
    return [...this.capabilities.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).map((record) => structuredClone(record));
  }
  async getCapability(id) {
    const found = this.capabilities.get(id);
    return found ? structuredClone(found) : null;
  }
  async createCapability(record) {
    this.capabilities.set(record.id, structuredClone(record));
  }
  async saveCapability(record) {
    if (!this.capabilities.has(record.id)) {
      throw new OnlineStoreError("not_found", "找不到这个评审模型配置。");
    }
    this.capabilities.set(record.id, structuredClone(record));
  }
  async deleteCapability(id) {
    return this.capabilities.delete(id);
  }
}
function quotaError(error) {
  const message = error.message ?? "";
  if (message.includes("MST_ACTIVE_LIMIT")) {
    return new OnlineStoreError("active_limit", "已有未完成的测试，请先继续或取消它。");
  }
  if (message.includes("MST_DAILY_LIMIT")) {
    return new OnlineStoreError("daily_limit", "今天的测试额度已用完。");
  }
  if (message.includes("MST_GLOBAL_LIMIT")) {
    return new OnlineStoreError("global_limit", "当前测试人数较多，请稍后再试。");
  }
  return new OnlineStoreError("database_error", "在线存储暂时不可用。");
}

class PostgresOnlineStore {
  db;
  constructor(url, secretKey) {
    this.db = b(url, secretKey);
  }
  async createRun(ownerId, run, limits) {
    const { error } = await this.db.rpc("mst_create_run", {
      p_id: run.id,
      p_owner: ownerId,
      p_state: run,
      p_max_active: limits.maxActiveRuns,
      p_daily_limit: limits.dailyRunLimit,
      p_active_minutes: limits.activeMinutes,
      p_max_global: limits.maxGlobalActive
    });
    if (error)
      throw quotaError(error);
  }
  async getRun(ownerId, id) {
    const { data, error } = await this.db.from("mst_runs").select("state, version").eq("id", id).eq("owner_id", ownerId).maybeSingle();
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    if (!data)
      return null;
    const row = data;
    return { run: row.state, version: row.version };
  }
  async listRuns(ownerId) {
    const { data, error } = await this.db.from("mst_runs").select("state, version").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(100);
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    return data?.map((row) => ({ run: row.state, version: row.version })) ?? [];
  }
  async saveRun(ownerId, run, expectedVersion) {
    const { data, error } = await this.db.from("mst_runs").update({
      state: run,
      version: expectedVersion + 1,
      updated_at: new Date().toISOString()
    }).eq("id", run.id).eq("owner_id", ownerId).eq("version", expectedVersion).select("version").maybeSingle();
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    if (!data) {
      throw new OnlineStoreError("conflict", "这个测试已经被另一个请求更新，请刷新后再试。");
    }
    return data.version;
  }
  async deleteRun(ownerId, id) {
    const { data, error } = await this.db.from("mst_runs").delete().eq("id", id).eq("owner_id", ownerId).select("id");
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    return Array.isArray(data) && data.length > 0;
  }
  async listCapabilities() {
    const { data, error } = await this.db.from("mst_capabilities").select("*").order("updated_at", { ascending: false }).limit(100);
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    return Array.isArray(data) ? data.map(capabilityFromRow) : [];
  }
  async getCapability(id) {
    const { data, error } = await this.db.from("mst_capabilities").select("*").eq("id", id).maybeSingle();
    if (error)
      throw new OnlineStoreError("database_error", "在线存储暂时不可用。");
    return data ? capabilityFromRow(data) : null;
  }
  async createCapability(record) {
    const { error } = await this.db.from("mst_capabilities").insert(capabilityToRow(record));
    if (error)
      throw new OnlineStoreError("database_error", "无法保存评审模型配置。");
  }
  async saveCapability(record) {
    const { data, error } = await this.db.from("mst_capabilities").update(capabilityToRow(record)).eq("id", record.id).select("id").maybeSingle();
    if (error)
      throw new OnlineStoreError("database_error", "无法保存评审模型配置。");
    if (!data)
      throw new OnlineStoreError("not_found", "找不到这个评审模型配置。");
  }
  async deleteCapability(id) {
    const { data, error } = await this.db.from("mst_capabilities").delete().eq("id", id).select("id");
    if (error)
      throw new OnlineStoreError("database_error", "无法删除评审模型配置。");
    return Array.isArray(data) && data.length > 0;
  }
}
function capabilityFromRow(row) {
  return {
    id: String(row.id),
    label: String(row.label),
    kind: "judge",
    protocol: String(row.protocol),
    baseUrl: String(row.base_url),
    model: String(row.model),
    encryptedSecret: row.secret_encrypted,
    secretHint: String(row.secret_hint ?? ""),
    timeoutMs: Number(row.timeout_ms),
    maxOutputTokens: Number(row.max_output_tokens),
    enabled: Boolean(row.enabled),
    updatedBy: String(row.updated_by ?? ""),
    updatedAt: String(row.updated_at)
  };
}
function capabilityToRow(record) {
  return {
    id: record.id,
    label: record.label,
    kind: record.kind,
    protocol: record.protocol,
    base_url: record.baseUrl,
    model: record.model,
    secret_encrypted: record.encryptedSecret,
    secret_hint: record.secretHint,
    timeout_ms: record.timeoutMs,
    max_output_tokens: record.maxOutputTokens,
    enabled: record.enabled,
    updated_by: record.updatedBy,
    updated_at: record.updatedAt
  };
}

// src/online/crypto.ts
import { createCipheriv, createDecipheriv, randomBytes as randomBytes2 } from "node:crypto";
function decodeKey(keyBase64) {
  if (!keyBase64) {
    throw new Error("Master key is not configured");
  }
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new Error("Master key must be 32 bytes encoded as base64");
  }
  return key;
}
function encryptSecret(plaintext, keyBase64) {
  const key = decodeKey(keyBase64);
  const iv = randomBytes2(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return {
    algorithm: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}
function secretHint(secret) {
  return secret.length > 4 ? `••••${secret.slice(-4)}` : "••••";
}

// src/online/handler.ts
var APP_NAME = "模型服务测试";
var APP_VERSION = "0.1.0";

class OnlineHttpError extends Error {
  status;
  code;
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...headers
    }
  });
}
function redirect(location, headers = {}) {
  return new Response(null, {
    status: 302,
    headers: {
      location,
      "cache-control": "no-store",
      ...headers
    }
  });
}
function errorResponse(status, code, message) {
  return json({ error: { code, message } }, status);
}
function parseInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed))
    return fallback;
  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}
function quotaLimits(env) {
  return {
    maxActiveRuns: parseInteger(env.MST_MAX_ACTIVE_RUNS, 1, 1, 10),
    dailyRunLimit: parseInteger(env.MST_DAILY_RUN_LIMIT, 10, 1, 1000),
    activeMinutes: parseInteger(env.MST_ACTIVE_MINUTES, 30, 2, 24 * 60),
    maxGlobalActive: parseInteger(env.MST_MAX_GLOBAL_ACTIVE, 50, 1, 500)
  };
}
function authenticate(request, env, now) {
  if (!env.MST_SESSION_SECRET)
    return null;
  const cookies = parseCookies(request.headers.get("cookie"));
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token)
    return null;
  return verifySessionToken(token, env.MST_SESSION_SECRET, now);
}
function requireUser(request, env, now) {
  const user = authenticate(request, env, now);
  if (!user) {
    throw new OnlineHttpError(401, "unauthorized", "请先登录有效的 new-api 账号。");
  }
  return user;
}
function assertSameOrigin(request) {
  if (!["POST", "DELETE", "PATCH", "PUT"].includes(request.method))
    return;
  const origin = request.headers.get("origin");
  if (!origin)
    return;
  if (origin !== new URL(request.url).origin) {
    throw new OnlineHttpError(403, "bad_origin", "不接受跨站写请求。");
  }
}
function isSuite(value) {
  return value === "quick" || value === "full";
}
function validateCreateBody(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new OnlineHttpError(400, "invalid_body", "请求体不是有效的 JSON 对象。");
  }
  const body = value;
  if (typeof body.protocol !== "string" || !PROTOCOL_IDS.includes(body.protocol)) {
    throw new OnlineHttpError(400, "unsupported_protocol", "请选择受支持的接口协议。");
  }
  if (typeof body.baseUrl !== "string" || !body.baseUrl.trim()) {
    throw new OnlineHttpError(400, "missing_base_url", "请填写 API 地址。");
  }
  if (typeof body.model !== "string" || !body.model.trim()) {
    throw new OnlineHttpError(400, "missing_model", "请填写目标模型。");
  }
  if (!isSuite(body.suite)) {
    throw new OnlineHttpError(400, "invalid_suite", "请选择快速体检或完整测试。");
  }
  return { protocol: body.protocol, baseUrl: body.baseUrl, model: body.model, suite: body.suite };
}
async function readJson(request) {
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    return parsed;
  } catch {
    throw new OnlineHttpError(400, "invalid_json", "请求体不是有效的 JSON。");
  }
}
function summarize(run) {
  const report = buildReport(run, getAdapter(run.target.protocol).capabilities);
  return {
    id: run.id,
    createdAt: run.createdAt,
    updatedAt: run.updatedAt,
    model: run.target.model,
    protocol: run.target.protocol,
    suite: run.suite,
    status: run.status,
    summary: report.summary,
    completedSteps: run.steps.filter((step) => step.result).length,
    totalSteps: run.steps.length
  };
}
function capabilityView(record) {
  return {
    id: record.id,
    label: record.label,
    kind: record.kind,
    protocol: record.protocol,
    baseUrl: record.baseUrl,
    model: record.model,
    secretHint: record.secretHint,
    timeoutMs: record.timeoutMs,
    maxOutputTokens: record.maxOutputTokens,
    enabled: record.enabled,
    updatedBy: record.updatedBy,
    updatedAt: record.updatedAt
  };
}
function validateCapabilityBody(value, existing) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new OnlineHttpError(400, "invalid_body", "请求体不是有效的 JSON 对象。");
  }
  const body = value;
  const label = typeof body.label === "string" ? body.label.trim() : "";
  const protocol = typeof body.protocol === "string" ? body.protocol : "";
  const baseUrl = typeof body.baseUrl === "string" ? body.baseUrl.trim() : "";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!label || label.length > 80)
    throw new OnlineHttpError(400, "invalid_label", "请填写配置名称（不超过 80 字）。");
  if (!PROTOCOL_IDS.includes(protocol)) {
    throw new OnlineHttpError(400, "unsupported_protocol", "请选择受支持的接口协议。");
  }
  if (!baseUrl)
    throw new OnlineHttpError(400, "missing_base_url", "请填写评审服务的 API 地址。");
  try {
    parseAndValidateBaseUrl(baseUrl, { allowInsecureHttp: true, allowedPorts: null });
  } catch (error) {
    const mapped = asServiceError(error);
    throw new OnlineHttpError(400, mapped.kind, mapped.message);
  }
  if (!model)
    throw new OnlineHttpError(400, "missing_model", "请填写评审模型。");
  const rawApiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!existing && !rawApiKey) {
    throw new OnlineHttpError(400, "missing_api_key", "请填写评审服务的 API Key。");
  }
  const timeoutMs = typeof body.timeoutMs === "number" && Number.isFinite(body.timeoutMs) ? Math.min(1e5, Math.max(1000, Math.trunc(body.timeoutMs))) : existing?.timeoutMs ?? 30000;
  const maxOutputTokens = typeof body.maxOutputTokens === "number" && Number.isFinite(body.maxOutputTokens) ? Math.min(2048, Math.max(1, Math.trunc(body.maxOutputTokens))) : existing?.maxOutputTokens ?? 256;
  const enabled = typeof body.enabled === "boolean" ? body.enabled : existing?.enabled ?? true;
  return { label, protocol, baseUrl: baseUrl.replace(/\/+$/, ""), model, apiKey: rawApiKey || null, timeoutMs, maxOutputTokens, enabled };
}
function onlineConfig(env) {
  const policy = runnerPolicyFromEnv(env);
  const newApiBase = env.MST_NEW_API_URL?.replace(/\/+$/, "");
  return {
    appName: APP_NAME,
    version: APP_VERSION,
    mode: "online",
    suiteVersion: SUITE_VERSION,
    protocols: PROTOCOL_CAPABILITIES,
    features: {
      history: true,
      quota: true,
      judge: false,
      adminCapabilities: true,
      login: true,
      sessions: true
    },
    policy: {
      allowPrivateNetwork: false,
      allowInsecureHttp: policy.allowInsecureHttp,
      timeoutMs: policy.timeoutMs
    },
    loginUrl: newApiBase ? `${newApiBase}/api/model-test/start` : null
  };
}
function defaultRunnerCaller() {
  return async ({ url, body, token }) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${token}`
      },
      body
    });
    if (!response.ok) {
      throw new OnlineHttpError(502, "runner_unavailable", "测试执行器暂时不可用。");
    }
    try {
      const parsed = await response.json();
      if (typeof parsed?.ok !== "boolean")
        throw new Error("invalid result");
      return parsed;
    } catch {
      throw new OnlineHttpError(502, "runner_invalid_response", "测试执行器返回了无法识别的结果。");
    }
  };
}
function mapStoreError(error) {
  if (error instanceof OnlineStoreError) {
    const status = error.code === "active_limit" || error.code === "daily_limit" ? 429 : error.code === "global_limit" ? 503 : error.code === "not_found" ? 404 : error.code === "conflict" ? 409 : 503;
    throw new OnlineHttpError(status, error.code, error.message);
  }
  throw error;
}
function createOnlineHandler(options) {
  const env = options.env;
  const now = options.now ?? (() => new Date);
  const invokeRunner = options.invokeRunner ?? defaultRunnerCaller();
  const cookieSecure = env.MST_COOKIE_SECURE !== "0";
  return async function handle(request) {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const method = request.method.toUpperCase();
      assertSameOrigin(request);
      if (path === "/api/config" && method === "GET") {
        return json(onlineConfig(env));
      }
      if (path === "/api/auth/login" && method === "GET") {
        const loginUrl = onlineConfig(env).loginUrl;
        if (!loginUrl)
          return errorResponse(503, "login_not_configured", "登录地址还未配置。");
        return redirect(loginUrl);
      }
      if (path === "/api/auth/callback" && method === "GET") {
        const token = url.searchParams.get("token") ?? "";
        if (!env.MST_SSO_SECRET)
          return errorResponse(503, "sso_not_configured", "登录密钥还未配置。");
        const user2 = verifySsoToken(token, env.MST_SSO_SECRET, now());
        if (!user2)
          return errorResponse(401, "invalid_sso_token", "登录票据无效或已过期，请从 new-api 重新进入。");
        if (!env.MST_SESSION_SECRET)
          return errorResponse(503, "session_not_configured", "会话密钥还未配置。");
        const session = issueSessionToken(user2, env.MST_SESSION_SECRET, now());
        return redirect("/#/new", { "set-cookie": buildSessionCookie(session, cookieSecure) });
      }
      if (path === "/api/auth/session" && method === "GET") {
        const user2 = authenticate(request, env, now());
        if (!user2)
          return errorResponse(401, "unauthorized", "尚未登录。");
        return json({ user: { id: user2.id, role: user2.role, isAdmin: isAdmin(user2) } });
      }
      if (path === "/api/auth/logout" && method === "POST") {
        return json({ ok: true }, 200, { "set-cookie": clearSessionCookie(cookieSecure) });
      }
      const user = requireUser(request, env, now());
      if (!options.store) {
        return errorResponse(503, "store_not_configured", "在线存储还未配置。");
      }
      const store = options.store;
      if (path.startsWith("/api/admin/")) {
        if (!isAdmin(user)) {
          throw new OnlineHttpError(403, "admin_required", "只有管理员可以管理评审模型配置。");
        }
        if (path === "/api/admin/capabilities" && method === "GET") {
          const records = await store.listCapabilities();
          return json({ capabilities: records.map(capabilityView) });
        }
        if (path === "/api/admin/capabilities" && method === "POST") {
          const input = validateCapabilityBody(await readJson(request), null);
          if (!env.MST_CONFIG_KEY) {
            throw new OnlineHttpError(503, "config_key_not_configured", "在线配置加密主密钥还未配置。");
          }
          const updatedAt = now();
          const encryptedSecret = encryptSecret(input.apiKey, env.MST_CONFIG_KEY);
          const record = {
            id: randomUUID2(),
            label: input.label,
            kind: "judge",
            protocol: input.protocol,
            baseUrl: input.baseUrl,
            model: input.model,
            encryptedSecret,
            secretHint: secretHint(input.apiKey),
            timeoutMs: input.timeoutMs,
            maxOutputTokens: input.maxOutputTokens,
            enabled: input.enabled,
            updatedBy: user.id,
            updatedAt: updatedAt.toISOString()
          };
          await store.createCapability(record);
          return json({ capability: capabilityView(record) }, 201);
        }
        const capabilityMatch = /^\/api\/admin\/capabilities\/([^/]+)$/.exec(path);
        if (capabilityMatch && method === "PUT") {
          const id = decodeURIComponent(capabilityMatch[1]);
          const existing = await store.getCapability(id);
          if (!existing)
            throw new OnlineHttpError(404, "capability_not_found", "找不到这个评审模型配置。");
          const input = validateCapabilityBody(await readJson(request), existing);
          let encryptedSecret = existing.encryptedSecret;
          let hint = existing.secretHint;
          if (input.apiKey) {
            if (!env.MST_CONFIG_KEY) {
              throw new OnlineHttpError(503, "config_key_not_configured", "在线配置加密主密钥还未配置。");
            }
            encryptedSecret = encryptSecret(input.apiKey, env.MST_CONFIG_KEY);
            hint = secretHint(input.apiKey);
          }
          const record = {
            ...existing,
            label: input.label,
            protocol: input.protocol,
            baseUrl: input.baseUrl,
            model: input.model,
            encryptedSecret,
            secretHint: hint,
            timeoutMs: input.timeoutMs,
            maxOutputTokens: input.maxOutputTokens,
            enabled: input.enabled,
            updatedBy: user.id,
            updatedAt: now().toISOString()
          };
          await store.saveCapability(record);
          return json({ capability: capabilityView(record) });
        }
        if (capabilityMatch && method === "DELETE") {
          const removed = await store.deleteCapability(decodeURIComponent(capabilityMatch[1]));
          if (!removed)
            throw new OnlineHttpError(404, "capability_not_found", "找不到这个评审模型配置。");
          return json({ ok: true });
        }
        throw new OnlineHttpError(404, "not_found", "接口不存在。");
      }
      if (path === "/api/runs" && method === "GET") {
        const runs = await store.listRuns(user.id);
        return json({ runs: runs.map((item) => summarize(item.run)) });
      }
      if (path === "/api/runs" && method === "POST") {
        const input = validateCreateBody(await readJson(request));
        const capabilities = getAdapter(input.protocol).capabilities;
        const policy = {
          allowPrivateNetwork: true,
          allowInsecureHttp: true,
          allowedPorts: null,
          timeoutMs: 1,
          maxResponseBytes: 1
        };
        let run;
        try {
          run = createRunRecord(input, capabilities, policy);
        } catch (error) {
          const serviceError = asServiceError(error);
          throw new OnlineHttpError(400, serviceError.kind, serviceError.message);
        }
        try {
          await store.createRun(user.id, run, quotaLimits(env));
        } catch (error) {
          mapStoreError(error);
        }
        return json({ run: toPublicRun(run), report: buildReport(run, capabilities) }, 201);
      }
      const stepMatch = /^\/api\/runs\/([^/]+)\/steps\/(.+)$/.exec(path);
      if (stepMatch && method === "POST") {
        const runId = decodeURIComponent(stepMatch[1]);
        const stepId = decodeURIComponent(stepMatch[2]);
        const stored = await store.getRun(user.id, runId);
        if (!stored)
          throw new OnlineHttpError(404, "run_not_found", "找不到这次测试。");
        const run = stored.run;
        const step = run.steps.find((candidate) => candidate.id === stepId);
        if (!step)
          throw new OnlineHttpError(404, "step_not_found", "找不到这个测试步骤。");
        const capabilities = getAdapter(run.target.protocol).capabilities;
        if (step.result) {
          return json({ run: toPublicRun(run), report: buildReport(run, capabilities) });
        }
        if (run.status === "cancelled" || run.status === "completed" || run.status === "partial") {
          throw new OnlineHttpError(409, "run_closed", "这次测试已经结束，不能再执行步骤。");
        }
        if (run.steps.some((candidate) => candidate.ordinal < step.ordinal && !candidate.result)) {
          throw new OnlineHttpError(409, "step_out_of_order", "请按顺序执行测试步骤。");
        }
        const body = await readJson(request);
        const apiKey = body.apiKey;
        if (typeof apiKey !== "string" || !apiKey.trim()) {
          throw new OnlineHttpError(400, "missing_api_key", "请填写 API Key。");
        }
        const runnerUrl = env.MST_RUNNER_URL;
        const runnerSecret = env.MST_RUNNER_SECRET;
        if (!runnerUrl || !runnerSecret) {
          throw new OnlineHttpError(503, "runner_not_configured", "测试执行器还未配置。");
        }
        const startedAt = now().toISOString();
        const material = materializeStep(run, step);
        const payload = {
          protocol: run.target.protocol,
          baseUrl: run.target.baseUrl,
          model: run.target.model,
          input: material.input,
          apiKey: apiKey.trim()
        };
        const runnerBody = JSON.stringify(payload);
        const runnerToken = issueRunnerToken(run.id, step.id, runnerBody, runnerSecret, now());
        let runnerResult;
        try {
          runnerResult = await invokeRunner({ url: runnerUrl, body: runnerBody, token: runnerToken });
        } catch (error) {
          if (error instanceof OnlineHttpError)
            throw error;
          throw new OnlineHttpError(502, "runner_unavailable", "测试执行器暂时不可用。");
        }
        let stepResult;
        if (runnerResult.ok && runnerResult.invocation) {
          stepResult = evaluateInvocation(step, material, runnerResult.invocation, startedAt);
        } else if (!runnerResult.ok && runnerResult.error) {
          stepResult = evaluateFailure(step, runnerErrorFromPayload(runnerResult), startedAt);
        } else {
          throw new OnlineHttpError(502, "runner_invalid_response", "测试执行器返回了不完整的结果。");
        }
        attachStepResult(run, step.id, stepResult, now());
        if (shouldAbortAfterStep(step, stepResult)) {
          markRemainingSkipped(run, step.ordinal + 1);
        }
        try {
          await store.saveRun(user.id, run, stored.version);
        } catch (error) {
          mapStoreError(error);
        }
        return json({ run: toPublicRun(run), report: buildReport(run, capabilities) });
      }
      const cancelMatch = /^\/api\/runs\/([^/]+)\/cancel$/.exec(path);
      if (cancelMatch && method === "POST") {
        const runId = decodeURIComponent(cancelMatch[1]);
        const stored = await store.getRun(user.id, runId);
        if (!stored)
          throw new OnlineHttpError(404, "run_not_found", "找不到这次测试。");
        const run = stored.run;
        cancelRun(run, now());
        try {
          await store.saveRun(user.id, run, stored.version);
        } catch (error) {
          mapStoreError(error);
        }
        return json({
          run: toPublicRun(run),
          report: buildReport(run, getAdapter(run.target.protocol).capabilities)
        });
      }
      const runMatch = /^\/api\/runs\/([^/]+)$/.exec(path);
      if (runMatch && method === "GET") {
        const stored = await store.getRun(user.id, decodeURIComponent(runMatch[1]));
        if (!stored)
          throw new OnlineHttpError(404, "run_not_found", "找不到这次测试。");
        return json({
          run: toPublicRun(stored.run),
          report: buildReport(stored.run, getAdapter(stored.run.target.protocol).capabilities)
        });
      }
      if (runMatch && method === "DELETE") {
        const deleted = await store.deleteRun(user.id, decodeURIComponent(runMatch[1]));
        if (!deleted)
          throw new OnlineHttpError(404, "run_not_found", "找不到这次测试。");
        return json({ ok: true });
      }
      return errorResponse(404, "not_found", "接口不存在。");
    } catch (error) {
      if (error instanceof OnlineHttpError) {
        return errorResponse(error.status, error.code, error.message);
      }
      if (error instanceof OnlineStoreError) {
        try {
          mapStoreError(error);
        } catch (mapped) {
          if (mapped instanceof OnlineHttpError) {
            return errorResponse(mapped.status, mapped.code, mapped.message);
          }
        }
      }
      console.error("Unhandled online request error");
      return errorResponse(500, "internal_error", "服务器内部错误。");
    }
  };
}

// src/online/edgeone.ts
function storeFor(env) {
  const url = env.MST_PG_URL ?? env.MY_PG_URL;
  const secret = env.MST_PG_SECRET_KEY ?? env.MY_PG_SECRET_KEY;
  if (!url || !secret)
    return null;
  return new PostgresOnlineStore(url, secret);
}
async function onRequest(context) {
  const env = {
    ...process.env,
    ...context.env ?? {}
  };
  const handler = createOnlineHandler({
    env,
    store: storeFor(env)
  });
  return handler(context.request);
}
var edgeone_default = onRequest;
export {
  onRequest,
  edgeone_default as default
};
