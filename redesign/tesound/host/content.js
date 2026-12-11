// Text and existing PURE assets for the template's fourteen sections.
export function content({images, products, current, currency, price, free, totals}) {
  const size = String(current.size).replace(/(\d)mg$/i, '$1 mg')
  const title = current.name + ' ' + size
  const productLink = (currency === 'CA$' ? '/ca' : '') + '/product/' + current.id
  const researchOnly = 'Laboratory research only. Not for human or animal use.'
  const colors = ['rgb(26, 26, 26)', 'rgb(110, 110, 110)', 'rgb(228, 223, 214)']
  const finishes = products.map((product, index) => ({
    name: product.name, color: colors[index], image: product.image || images['featured' + index]
  }))
  const link = (label, link) => ({label, link})
  const compound = {
    'bpc-157': 'A chain of 15 amino acids studied in tendon tissue and cell cultures.',
    'ghk-cu': 'Researchers study how a chain of three amino acids binds a copper ion.',
    'tb-500': 'A fragment of thymosin beta-4. Check the supplier report for the exact material tested.'
  }
  const coverage = {
    'bpc-157': 'Two supplier reports list BPC-157 at 5 mg. Check the sample lot before relying on either report.',
    'ghk-cu': 'Three supplier reports list GHK-Cu at 50 mg. Check the sample lot before relying on a report.',
    'tb-500': 'The archive lists a 10 mg TB-500 sample. There is no published report for this 5 mg size.'
  }
  const sample = (quote, name, meta, id) => ({quote, name, meta, link: '/coas#report-' + id})
  return {
    TSNav: {
      brand: 'PURE LABS', brandLink: '#top',
      links: [
        link('Samples', '#silence'), link('Testing', '#features'), link('Vial guide', '#details'),
        link('Reports', '#reviews'), link('Support', '#faq')
      ],
      buyLabel: 'Buy — ' + price, buyLink: '#buy'
    },
    TSHero: {
      badge: 'PURE', chip: 'Research supply · Ontario',
      line1: 'Pure Peptides.', line2: 'Nothing else.',
      lead: 'Explore our peptides, compare vial sizes and check supplier reports. ' + researchOnly,
      primaryLabel: 'Buy now', primaryPrice: price, primaryLink: '#buy',
      secondaryLabel: 'Explore the lab', secondaryLink: '#silence',
      showRating: false, rating: '', ratingText: '',
      perks: [{label: totals.reports + ' original supplier reports'}, {label: 'US & Canada shipping'}, {label: 'Search by lot'}],
      stageLabel: title, stagePrice: price, finishes,
      stageButton: 'Add to bag', stageButtonLink: '#buy',
      specs: [
        {value: String(totals.products), label: 'Catalog products'},
        {value: String(totals.variants), label: 'Product and size options'},
        {value: String(totals.reports), label: 'Supplier reports'},
        {value: String(totals.guides), label: 'Research guides'}
      ]
    },
    TSStatement: {
      label: 'The label',
      sentence: 'Two vials can carry the same name and come from different lots. Start with the compound, then check the size and the sample number.',
      chips: ['Compound', 'Vial size', 'Sample lot', 'Report ID'].map(label => ({label})),
      buttonLabel: 'How to read a report', buttonLink: '/research-documentation/reading-a-coa'
    },
    TSSilence: {
      label: 'Sample search', line1: 'One vial.', line2: 'Which report?',
      lead: 'Start with the full archive. Narrow the results to BPC-157, then to the 5 mg size.',
      modes: [
        {label: 'All', value: totals.reports, image: images.noise, blur: 0, calm: 0,
          note: 'Each report describes the sample a supplier submitted to a laboratory.'},
        {label: 'BPC-157', value: 5, image: images.noise, blur: 6, calm: 0.58,
          note: 'Five reports cover BPC-157 across two vial sizes, 5 mg and 10 mg.'},
        {label: '5 mg', value: 2, image: images.calm, blur: 0, calm: 0.95,
          note: 'Two reports list 5 mg. Check your lot number to see whether either sample matches.'}
      ],
      unit: 'Supplier reports'
    },
    TSFeatures: {
      label: 'Documentation', line1: 'What the lab', line2: 'actually tested.',
      lead: 'The sample, the method and the result belong together. Here’s what to look for in the original document.',
      imageCard: {image: images.darkCup, label: '01 — Identity', title: 'Start with the full name.',
        text: 'Look for the exact compound or blend listed on your vial.'},
      statCard: {label: '02 — Coverage', title: 'Product and size options with a supplier report.',
        value: 48, unit: 'of ' + totals.variants, segments: 10, footLeft: 'Full archive', footRight: totals.reports + ' reports'},
      cards: [
        {label: '03 — Vial size', title: 'Compare the mass on the label with the sample.', visual: 'scale', value: '5 mg', position: 57, item1: '', item2: '', status: ''},
        {label: '04 — Lot number', title: 'Check the same number in both places.', visual: 'devices', value: '', position: 50, item1: 'Vial label', item2: 'Lab report', status: 'Lot ID'},
        {label: '05 — Method', title: 'Read how the lab measured the sample.', visual: 'rings', value: '', position: 50, item1: '', item2: '', status: ''}
      ]
    },
    TSDetails: {
      label: 'Vial guide', line1: 'Look closer.', line2: '',
      lead: 'Select a point to see what to check when a shipment arrives.',
      image: images.float,
      points: [
        {title: 'Compound', text: 'Compare the printed name with the compound on your order confirmation.', x: 35, y: 57, image: images.cushion},
        {title: 'Vial size', text: 'Check the number and the unit. A 5 mg sample and a 10 mg sample need separate records.', x: 63, y: 51, image: images.hinge},
        {title: 'Lot number', text: 'Record the lot before storing the vial. If the report lists another lot, ask us for the matching record.', x: 66.5, y: 70, image: images.dial}
      ]
    },
    TSLifestyle: {
      label: 'Receiving', line1: 'From Ontario', line2: 'to your lab.',
      lead: 'Track your shipment, check each vial on arrival and keep the report with your receiving records.',
      items: [
        {image: images.terminal, caption: 'Dispatch', meta: '01'},
        {image: images.morning, caption: 'Inspection', meta: '02'},
        {image: images.night, caption: 'Records', meta: '03'}
      ]
    },
    TSCompare: {
      label: 'Order options', line1: 'One vial', line2: 'or a full run.',
      lead: 'Choose volume pricing for ten or more units of one compound. Different sizes count toward the same tier.',
      usTitle: 'Volume', themTitle: 'Standard',
      rows: [
        {label: 'Minimum', us: '10 units', them: '1 unit'},
        {label: 'Price basis', us: 'Bulk list', them: 'Retail'},
        {label: '10–49 units', us: '50% off', them: 'Retail'},
        {label: '50+ units', us: '60% off', them: 'Retail'},
        {label: 'Tier applies to', us: 'Compound', them: 'No tier'},
        {label: 'Order via', us: 'Volume pricing', them: 'Catalog'}
      ]
    },
    TSReviews: {
      label: 'Lab reports', line1: 'Original reports.', line2: 'Supplier samples.',
      buttonLabel: 'Open the archive', buttonLink: '/coas',
      score: String(totals.reports), scoreNote: 'Reports by date, from 2025 through each quarter of 2026.',
      // 2 reports in 2025, then 8, 17, 58 and 2 by report_date in 2026.
      barLabels: ['2025', 'Q1', 'Q2', 'Q3', 'Q4'], bars: [2, 9, 20, 67, 2],
      verifiedLabel: '',
      reviews: [
        sample('BPC-157 · 5 mg', 'Optiq Health Labs, LLC', '0327.OPT.260729-R1', 'p99-0327-opt-260729-r1'),
        sample('GHK-Cu · 50 mg', 'Accurate Test Labs', 'ATL-37542', 'p99-atl-37542'),
        sample('TB-500 · 10 mg', 'Optiq Health Labs, LLC', '0320.OPT.260729-R1', 'p99-0320-opt-260729-r1'),
        sample('NAD+ · 1,000 mg', 'Accurate Test Labs', 'ATL-37555', 'p99-atl-37555')
      ]
    },
    TSBuy: {
      label: 'Laboratory research only', title, rating: '', ratingText: '', ratingLink: '/coas',
      currency, price: current.price, comparePrice: 0, badge: 'Per vial', splitText: '',
      finishLabel: 'Compound', finishes,
      gallery: [images.float, images.cushion, images.hinge, images.dial].map(image => ({image})),
      addLabel: 'Add to bag', checkoutLink: '/cart',
      expressLabel: 'View all sizes and reports', expressLink: productLink,
      perks: [
        {icon: 'truck', text: 'Ships from Waterloo, Ontario'},
        {icon: 'moon', text: 'Typically 1–3 business days to dispatch'},
        {icon: 'return', text: 'Tracking after dispatch'},
        {icon: 'shield', text: 'For in vitro research only'}
      ],
      accordion: [
        {title: 'About ' + current.name, text: compound[current.id] + ' ' + researchOnly},
        {title: 'Supplier reports', text: coverage[current.id]},
        {title: 'Shipping and returns', text: 'Enter your address at checkout for available rates. If an item arrives damaged or incorrect, keep the packaging and contact us with your order number.'}
      ]
    },
    TSFAQ: {
      label: 'Support', line1: 'Questions,', line2: 'answered.',
      helpText: 'Need a lot record?', helpLinkLabel: 'Contact PURE Labs', helpLink: '/contact',
      avatars: [{image: images.morning}, {image: images.terminal}],
      items: [
        {q: 'Who can order?', a: 'PURE Labs supplies research professionals and organizations for in vitro laboratory work. Materials are not for human or animal use.'},
        {q: 'What is a COA?', a: 'A certificate of analysis records the results a laboratory reported for a specific sample. Check the compound, size, lot identifier and test method.'},
        {q: 'Does the report match my vial?', a: 'The archive covers supplier samples. A matching name and size alone cannot identify your shipment. Compare the lot numbers or ask us to check.'},
        {q: 'When will my order ship?', a: 'Processing typically takes 1–3 business days after payment confirmation. Estimated transit is 3–7 business days after dispatch, depending on the carrier and destination.'},
        {q: 'When is shipping free?', a: 'Standard shipping is free on eligible US orders from US$100 and Canadian orders from CA$150 after discounts. Checkout confirms eligibility for your address.'}
      ]
    },
    TSFinal: {
      image: images.space, line1: 'Find your', line2: 'compound.',
      lead: 'Compare sizes and check the supplier records before you order. ' + researchOnly,
      buttonLabel: 'Shop ' + current.name, buttonPrice: price, buttonLink: '#buy'
    },
    TSFooter: {
      newsText: 'Find a supplier report by compound, lot number or report ID.',
      placeholder: 'Compound, lot or report ID', buttonLabel: 'Search', formAction: '/coas', thanks: '',
      col1: {heading: 'Shop', links: [
        link('All products', '/shop'), link('Volume pricing', '/volume-pricing'),
        link('Subscriptions', '/subscribe-and-save'), link('Memberships', '/memberships')
      ]},
      col2: {heading: 'Research', links: [
        link('Lab reports', '/coas'), link('Research library', '/research-documentation'),
        link('Calculators', '/research-tools'), link('Research use policy', '/research-use-policy')
      ]},
      col3: {heading: 'Support', links: [
        link('Contact', '/contact'), link('Track order', '/track-order'), link('Account', '/my-account'), link('Shipping', '/shipping-policy'), link('Returns', '/refund-policy')
      ]},
      wordmark: 'PURELABS', copyright: '© 2026 PURE Labs',
      legal: [link('Privacy', '/privacy-policy'), link('Terms', '/terms-and-conditions'), link('About us', '/about')]
    },
    TSBag: {
      productName: title, price: current.price, currency, barButton: 'Add to bag', title: 'Your bag',
      freeShippingAt: free, shipDone: 'Free standard shipping threshold reached.',
      shipTodo: '{amount} to the free standard shipping threshold.',
      emptyText: 'Your bag is empty.', subtotalLabel: 'Subtotal',
      note: 'Shipping, discounts and taxes are confirmed at checkout.',
      checkoutLabel: 'Review cart', checkoutLink: '/cart', removeLabel: 'Remove'
    }
  }
}
