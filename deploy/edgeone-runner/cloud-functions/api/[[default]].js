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

// src/online/runner.ts
import { createHash } from "node:crypto";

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

// src/core/types.ts
var PROTOCOL_IDS = [
  "openai-chat",
  "openai-responses",
  "anthropic-messages",
  "gemini-generate-content"
];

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
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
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
      const chunk = parseDataJson(event.data);
      const type = typeof chunk.type === "string" ? chunk.type : event.event;
      if (type === "error") {
        throw errorFromEvent(chunk.error);
      }
      if (type === "message_start") {
        const message = chunk.message;
        if (message?.usage) {
          usageRaw = mergeUsage(usageRaw, message.usage);
        }
        if (typeof message?.model === "string") {
          responseModel = message.model;
        }
        continue;
      }
      if (type === "content_block_start") {
        const block = chunk.content_block;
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
        const delta = chunk.delta;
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
        if (chunk.usage) {
          usageRaw = mergeUsage(usageRaw, chunk.usage);
        }
        const delta = chunk.delta;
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
function extractParts(chunk) {
  const candidates = chunk.candidates;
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
      const chunk = parseDataJson(event.data);
      if (chunk.error) {
        const err = chunk.error;
        throw new ServiceError("http_bad_request", sanitizeMessage(String(err.message ?? "upstream error")));
      }
      if (chunk.usageMetadata && typeof chunk.usageMetadata === "object") {
        usageRaw = chunk.usageMetadata;
      }
      if (typeof chunk.modelVersion === "string") {
        responseModel = chunk.modelVersion;
      }
      const candidates = chunk.candidates;
      if (Array.isArray(candidates) && candidates[0] && typeof candidates[0] === "object") {
        const candidate = candidates[0];
        if (typeof candidate.finishReason === "string") {
          finishReason = candidate.finishReason;
        }
      }
      const extracted = extractParts(chunk);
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
      const chunk = parseDataJson(event.data);
      if (chunk.error) {
        const message = typeof chunk.error === "string" ? chunk.error : String(chunk.error?.message ?? "upstream error");
        throw new ServiceError("http_bad_request", sanitizeMessage(message));
      }
      if (chunk.usage && typeof chunk.usage === "object") {
        usageRaw = chunk.usage;
      }
      if (typeof chunk.model === "string") {
        responseModel = chunk.model;
      }
      const choices = chunk.choices;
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
      const chunk = parseDataJson(event.data);
      const type = typeof chunk.type === "string" ? chunk.type : event.event;
      if (type === "response.output_text.delta") {
        if (typeof chunk.delta === "string" && chunk.delta) {
          timer.answerToken();
          answer += chunk.delta;
          sawContent = true;
        }
        continue;
      }
      if (type.includes("reasoning") && type.endsWith(".delta")) {
        if (typeof chunk.delta === "string" && chunk.delta) {
          timer.reasoningToken();
          sawContent = true;
        }
        continue;
      }
      if (type === "response.completed" || type === "response.incomplete") {
        const result = chunk.response;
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
        const responseValue = chunk.response;
        const errorValue = responseValue?.error ?? chunk.error;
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

// src/online/auth.ts
import { createHmac, timingSafeEqual } from "node:crypto";
var SESSION_TTL_SECONDS = 8 * 60 * 60;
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

// src/online/runner.ts
function bodyHash(body) {
  return createHash("sha256").update(body).digest("hex");
}
function nowSeconds(now) {
  return Math.floor(now.getTime() / 1000);
}
function validRunnerToken(token, secret, body, now) {
  const payload = verifyHs256(token, secret);
  if (!payload)
    return false;
  if (payload.iss !== "model-service-test" || payload.aud !== "model-service-test-runner" || payload.bodyHash !== bodyHash(body) || typeof payload.exp !== "number" || typeof payload.iat !== "number") {
    return false;
  }
  const nowEpoch = nowSeconds(now);
  return payload.exp > nowEpoch && payload.iat <= nowEpoch + 30;
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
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
function validateRunnerPayload(value) {
  if (!isRecord(value))
    throw new ServiceError("invalid_input", "Runner payload is invalid.");
  if (typeof value.protocol !== "string" || !PROTOCOL_IDS.includes(value.protocol)) {
    throw new ServiceError("invalid_input", "Runner protocol is invalid.");
  }
  if (typeof value.baseUrl !== "string" || typeof value.model !== "string" || typeof value.apiKey !== "string") {
    throw new ServiceError("invalid_input", "Runner target is incomplete.");
  }
  if (!isRecord(value.input) || !Array.isArray(value.input.parts)) {
    throw new ServiceError("invalid_input", "Runner input is invalid.");
  }
  const input = value.input;
  if (!Number.isInteger(input.maxOutputTokens) || input.maxOutputTokens < 1 || input.maxOutputTokens > 4096) {
    throw new ServiceError("invalid_input", "Output token limit is invalid.");
  }
  for (const part of input.parts) {
    if (!part || typeof part !== "object")
      throw new ServiceError("invalid_input", "Runner input part is invalid.");
    if (!["text", "image", "audio", "video"].includes(part.type)) {
      throw new ServiceError("invalid_input", "Runner input type is invalid.");
    }
    if (part.type === "text" && typeof part.text !== "string") {
      throw new ServiceError("invalid_input", "Runner text input is invalid.");
    }
    if (part.type !== "text" && (typeof part.dataBase64 !== "string" || typeof part.mimeType !== "string")) {
      throw new ServiceError("invalid_input", "Runner media input is invalid.");
    }
  }
  return {
    protocol: value.protocol,
    baseUrl: value.baseUrl,
    model: value.model,
    input,
    apiKey: value.apiKey
  };
}
async function handleRunnerRequest(request, env, options = {}) {
  if (request.method !== "POST") {
    return json({ ok: false, error: { code: "method_not_allowed" } }, 405);
  }
  const secret = env.MST_RUNNER_SECRET;
  if (!secret) {
    return json({ ok: false, error: { code: "runner_not_configured" } }, 503);
  }
  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : "";
  if (!token) {
    return json({ ok: false, error: { code: "unauthorized" } }, 401);
  }
  let body = "";
  try {
    body = await request.text();
  } catch {
    return json({ ok: false, error: { code: "invalid_body" } }, 400);
  }
  if (body.length > (options.maxBodyBytes ?? 5 * 1024 * 1024)) {
    return json({ ok: false, error: { code: "body_too_large" } }, 413);
  }
  if (!validRunnerToken(token, secret, body, options.now ?? new Date)) {
    return json({ ok: false, error: { code: "unauthorized" } }, 401);
  }
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return json({ ok: false, error: { code: "invalid_json" } }, 400);
  }
  const policy = options.policy ?? runnerPolicyFromEnv(env);
  try {
    const payload = validateRunnerPayload(parsed);
    const adapter = getAdapter(payload.protocol);
    const target = {
      protocol: payload.protocol,
      baseUrl: payload.baseUrl,
      model: payload.model
    };
    const invocation = await adapter.invoke(payload.input, target, payload.apiKey, policy);
    return json({ ok: true, invocation });
  } catch (error) {
    const serviceError = asServiceError(error);
    return json({
      ok: false,
      error: {
        kind: serviceError.kind,
        message: serviceError.message,
        ...serviceError.httpStatus !== undefined ? { httpStatus: serviceError.httpStatus } : {}
      }
    }, 200);
  }
}

// src/online/edgeone-runner.ts
async function onRequest(context) {
  const env = {
    ...process.env,
    ...context.env ?? {}
  };
  return handleRunnerRequest(context.request, env);
}
var edgeone_runner_default = onRequest;
export {
  onRequest,
  edgeone_runner_default as default
};
