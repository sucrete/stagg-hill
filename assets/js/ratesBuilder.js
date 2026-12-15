// ratesBuilder.js
// Pulls the Greens Fees and Membership Fees price tables from Sanity into the
// existing markup (ported from Deer Chase's sanity-prices.js).
//
// Each table wrapper in the HTML is tagged with its document id:
//   <div data-sanity-doc="weekdayRates"> … <h3> … <p> … <tbody> … </div>
// Membership tiers tag the <table> itself; their heading and description live in
// the top-left header cell (.th-wrap / .note). An uploaded application PDF
// replaces the href of the wrapper's a.pillock button.
//
// Fallback: the hardcoded HTML is the first paint and the fallback. A section is
// re-rendered only when its document is published, and any field missing from
// the document keeps what the HTML already shows. An empty field is treated as
// the editor's choice: empty label → default label, empty price → "--",
// empty description → nothing.

(function () {
  const SANITY_URL =
    "https://orv2fvsx.api.sanity.io/v2025-06-30/data/query/production";

  // Rows are [prefix, defaultLabel]. A price field is `${prefix}${suffix}`;
  // single-price tables use suffix "".
  const HOLES = ["9", "18"];
  const SINGLE = [""];
  const MONTHLY_YEARLY = ["Monthly", "Yearly"];

  const TIER = {
    variant: "tier",
    columns: MONTHLY_YEARLY,
    rows: [
      ["single", "Single"],
      ["family", "Family"],
      ["militarySingle", "Military Single"],
      ["militaryFamily", "Military Family"],
      ["junior", "Junior (Single Only)"],
      ["student", "Student (Single Only)"],
    ],
  };

  const PRICE_TABLES = {
    weekdayRates: {
      columns: HOLES,
      rows: [
        ["walk", "Walk"],
        ["ride", "Ride"],
        ["junior", "Junior"],
        ["cartFee", "Cart Fee"],
      ],
    },
    weekendRates: {
      columns: HOLES,
      rows: [
        ["walk", "Walk"],
        ["ride", "Ride"],
        ["junior", "Junior"],
        ["cartFee", "Cart Fee"],
      ],
    },
    twilightRates: {
      columns: SINGLE,
      rows: [
        ["walk", "Walk"],
        ["ride", "Ride"],
      ],
    },
    nonStandardRates: {
      columns: SINGLE,
      rows: [
        ["activeDutyMilitary", "Active Duty Military (with ID)"],
        ["collegeStudent", "College Student (with ID)"],
        ["usgaHandicapMenWomen", "USGA Handicap System, Men's or Women's"],
        ["usgaHandicapJunior", "USGA Handicap System, Junior's"],
      ],
    },
    trailFees: {
      columns: SINGLE,
      rows: [["memberOrNonMember", "Member or Non-Member"]],
    },
    drivingRangeRates: {
      columns: SINGLE,
      rows: [
        ["smallToken", "Small Token"],
        ["largeToken", "Large Token"],
        ["tenBucketRangeCard", "10 Bucket Range Card"],
      ],
    },
    pushCartRates: {
      columns: HOLES,
      rows: [
        ["pushCart", "Push Cart"],
        ["rentalClubs", "Rental Clubs"],
      ],
    },

    // Membership Fees page
    membershipPreface: { paragraphClass: "pull-it-back", hasPdf: true, columns: [], rows: [] },
    bogeyMembership: TIER,
    parMembership: TIER,
    birdieMembership: TIER,
    eagleMembership: TIER,
    memberCartFees: {
      columns: SINGLE,
      rows: [
        ["golfCartStorage", "Golf Cart Storage"],
        ["electricCartCharging", "Electric Golf Cart Charging"],
        ["annualTrailFees", "Annual Trail Fees"],
      ],
    },
    businessMemberships: {
      hasPdf: true,
      columns: SINGLE,
      rows: [
        ["rounds50", "50 Rounds of Golf"],
        ["rounds50Cart", "50 Rounds of Golf with Cart"],
        ["supplemental20", "Supplemental 20 Rounds of Golf"],
        ["supplemental20Cart", "Supplemental 20 Rounds of Golf with Cart"],
      ],
    },
  };

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------
  const isMissing = (v) => v === undefined || v === null;

  function el(tag, attrs = {}, text) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function formatPrice(value) {
    const v = String(value ?? "").trim();
    if (!v) return "--";
    return v.startsWith("$") ? v : `$${v}`;
  }

  // Read the current hardcoded rows so they can serve as per-field fallbacks.
  function readFallbackRows(tbody) {
    return [...tbody.querySelectorAll("tr")].map((tr) => ({
      label: tr.querySelector(".th-wrap")?.textContent.trim() ?? "",
      def: tr.querySelector(".note")?.textContent.trim() ?? "",
      prices: [...tr.querySelectorAll("td")].map((td) => td.textContent.trim()),
    }));
  }

  // -------------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------------
  function mapRows(doc, config, fallbackRows) {
    return config.rows.map(([prefix, defaultLabel], i) => {
      const fallback = fallbackRows[i] || { label: defaultLabel, def: "", prices: [] };

      const rawLabel = doc[`${prefix}Label`];
      const label = isMissing(rawLabel)
        ? fallback.label
        : String(rawLabel).trim() || defaultLabel;

      const rawDef = doc[`${prefix}Def`];
      const def = isMissing(rawDef) ? fallback.def : String(rawDef).trim();

      const prices = config.columns.map((suffix, c) => {
        const raw = doc[`${prefix}${suffix}`];
        return isMissing(raw) ? fallback.prices[c] || "--" : formatPrice(raw);
      });

      return { label, def, prices };
    });
  }

  function renderRows(tbody, rows) {
    tbody.replaceChildren(
      ...rows.map(({ label, def, prices }) => {
        const th = el("th", { scope: "row" });
        th.append(el("div", { class: "th-wrap" }, label));
        if (def) th.append(el("div", { class: "note" }, def));
        const tr = el("tr");
        tr.append(th, ...prices.map((p) => el("td", {}, p)));
        return tr;
      })
    );
  }

  // -------------------------------------------------------------------------
  // Portable Text: one shared renderer for every description
  // -------------------------------------------------------------------------
  const BLOCK_TAGS = {
    normal: "p",
    h1: "h1",
    h2: "h2",
    h3: "h3",
    h4: "h4",
    h5: "h5",
    h6: "h6",
    blockquote: "blockquote",
  };
  const DECORATOR_TAGS = {
    strong: "strong",
    em: "em",
    underline: "u",
    code: "code",
    "strike-through": "s",
  };

  function renderLink(href) {
    const url = String(href || "").trim();
    // Only allow safe schemes.
    if (!/^(https?:|mailto:|tel:|\/|#)/i.test(url)) return el("span");
    const a = el("a", { href: url, class: "link" });
    if (/^https?:/i.test(url) && new URL(url).hostname !== location.hostname) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    return a;
  }

  function renderSpan(span, markDefs) {
    let node = document.createTextNode(span.text || "");
    for (const mark of span.marks || []) {
      let wrapper;
      if (DECORATOR_TAGS[mark]) {
        wrapper = el(DECORATOR_TAGS[mark]);
      } else {
        const def = markDefs.find((d) => d._key === mark);
        if (def && def._type === "link") wrapper = renderLink(def.href);
      }
      if (wrapper) {
        wrapper.append(node);
        node = wrapper;
      }
    }
    return node;
  }

  function renderBlockChildren(block) {
    const markDefs = block.markDefs || [];
    return (block.children || []).map((child) =>
      child._type === "span"
        ? renderSpan(child, markDefs)
        : document.createTextNode("")
    );
  }

  // For the tier header-cell note: blocks flattened inline, separated by <br>.
  function renderInlinePortableText(blocks) {
    const out = [];
    for (const block of blocks || []) {
      if (block._type !== "block") continue;
      if (out.length) out.push(el("br"));
      out.push(...renderBlockChildren(block));
    }
    return out;
  }

  // Returns an array of DOM nodes (empty for an empty description).
  function renderPortableText(blocks, paragraphClass) {
    const out = [];
    let list = null;
    for (const block of blocks || []) {
      if (block._type !== "block") continue;
      if (block.listItem) {
        const tag = block.listItem === "number" ? "ol" : "ul";
        if (!list || list.tagName.toLowerCase() !== tag) {
          list = el(tag);
          out.push(list);
        }
        const li = el("li");
        li.append(...renderBlockChildren(block));
        list.append(li);
        continue;
      }
      list = null;
      const tag = BLOCK_TAGS[block.style] || "p";
      const node = el(tag, tag === "p" && paragraphClass ? { class: paragraphClass } : {});
      node.append(...renderBlockChildren(block));
      if (node.textContent.trim()) out.push(node);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Sections
  // -------------------------------------------------------------------------
  // Everything Portable Text can produce; the description is the run of these
  // that follows the heading (stops at e.g. the a.pillock button).
  const DESCRIPTION_TAGS = ["P", "H1", "H2", "H3", "H4", "H5", "H6", "UL", "OL", "BLOCKQUOTE"];

  // Replace the description elements that follow the heading with the rendered blocks.
  function renderDescription(heading, blocks, paragraphClass) {
    let next = heading.nextElementSibling;
    while (next && DESCRIPTION_TAGS.includes(next.tagName)) {
      const remove = next;
      next = next.nextElementSibling;
      remove.remove();
    }
    heading.after(...renderPortableText(blocks, paragraphClass));
  }

  // Point the application button at the uploaded PDF, or hide it when none is
  // uploaded. Only Sanity's own asset CDN counts, so a bad value can't point the
  // button elsewhere. (inline style, since .pillock sets its own display)
  function renderPdfLink(wrapper, url) {
    const link = wrapper.querySelector("a.pillock");
    if (!link) return;
    if (/^https:\/\/cdn\.sanity\.io\//.test(url || "")) {
      link.href = url;
      link.style.display = "";
    } else {
      link.style.display = "none";
    }
  }

  function renderTierHead(table, doc) {
    const title = table.querySelector("thead .th-wrap");
    const heading = String(doc.heading ?? "").trim();
    if (title && heading) title.textContent = heading;

    if (isMissing(doc.description)) return;
    const nodes = renderInlinePortableText(doc.description);
    let note = table.querySelector("thead .note");
    if (!nodes.length) {
      note?.remove();
      return;
    }
    if (!note && title) {
      note = el("div", { class: "note" });
      title.after(note);
    }
    note?.replaceChildren(...nodes);
  }

  function renderSection(wrapper, doc, config) {
    const tbody = wrapper.querySelector("tbody");

    if (config.variant === "tier") {
      renderTierHead(wrapper, doc);
    } else {
      const headingEl = wrapper.querySelector("h2, h3");
      const heading = String(doc.heading ?? "").trim();
      if (headingEl && heading) headingEl.textContent = heading;
      if (headingEl && !isMissing(doc.description)) {
        renderDescription(headingEl, doc.description, config.paragraphClass);
      }
    }

    if (config.hasPdf) renderPdfLink(wrapper, doc.applicationPdfUrl);

    if (tbody) renderRows(tbody, mapRows(doc, config, readFallbackRows(tbody)));
  }

  // -------------------------------------------------------------------------
  // Fetch + wire up
  // -------------------------------------------------------------------------
  async function fetchDocs(ids) {
    const query = `*[_id in ${JSON.stringify(ids)}]{ ..., "applicationPdfUrl": applicationPdf.asset->url }`;
    const url = `${SANITY_URL}?query=${encodeURIComponent(query)}&perspective=published`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Sanity request failed (${response.status})`);
    const { result = [] } = await response.json();
    return Object.fromEntries(result.map((d) => [d._id, d]));
  }

  async function loadRates() {
    const wrappers = [...document.querySelectorAll("[data-sanity-doc]")];
    const ids = [...new Set(wrappers.map((w) => w.dataset.sanityDoc))].filter(
      (id) => PRICE_TABLES[id]
    );
    if (!ids.length) return;

    const docs = await fetchDocs(ids);
    for (const wrapper of wrappers) {
      const id = wrapper.dataset.sanityDoc;
      const config = PRICE_TABLES[id];
      if (!config) continue;
      if (docs[id]) renderSection(wrapper, docs[id], config);
      // Application buttons show only for a PDF uploaded in the Studio, so an
      // unpublished doc hides its button too.
      else if (config.hasPdf) renderPdfLink(wrapper, null);
    }
  }

  loadRates().catch((err) => console.error("Sanity rates:", err));
})();
