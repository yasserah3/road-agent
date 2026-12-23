// Pure JS Node Registry, Graph Model, Compiler (separate HTML / CSS / JS),
// Vertical Auto-Layout Engine, and Smart Debug Analyzer for the Web UI tab.
// Zero DOM dependencies so it runs identically in browser and Node tests.

export const WEBUI_CATEGORIES = [
  { id: 'group', label: 'Structure & Groups', color: '#38bdf8', icon: '▦' },
  { id: 'nav', label: 'Navigation & Flow', color: '#a78bfa', icon: '⇅' },
  { id: 'content', label: 'Content & Elements', color: '#34d399', icon: '◧' },
  { id: 'auth', label: 'Forms & Auth', color: '#f59e0b', icon: '⚿' },
  { id: 'scene3d', label: '3D & Client HTML', color: '#22d3ee', icon: '◈' },
  { id: 'effects', label: 'Effects & Theme', color: '#f472b6', icon: '✦' },
  { id: 'logic', label: 'Data & Logic', color: '#fb7185', icon: '⚡' },
];

export const WEBUI_NODE_TYPES = [
  // ---- Structure & Groups (8) ----
  { type: 'page_group', category: 'group', isGroup: true, label: 'Page Group', desc: 'Defines a website page holding vertical child nodes', defaults: { title: 'Home', slug: 'home', isHome: true, bg: '' } },
  { type: 'header_group', category: 'group', isGroup: true, label: 'Header Group', desc: 'Global top header shared across pages', defaults: { title: 'Site Header', sticky: true } },
  { type: 'footer_group', category: 'group', isGroup: true, label: 'Footer Group', desc: 'Global bottom footer shared across pages', defaults: { title: 'Site Footer', copyright: '© 2026 Road Texture Agent' } },
  { type: 'section_group', category: 'group', isGroup: true, label: 'Section Group', desc: 'Vertical section band inside a page', defaults: { title: 'Overview', padding: '56px', align: 'center' } },
  { type: 'modal_group', category: 'group', isGroup: true, label: 'Modal Group', desc: 'Popup dialog triggered by buttons or links', defaults: { title: 'Details Modal', modalId: 'info-modal' } },
  { type: 'row_container', category: 'group', isGroup: false, label: 'Row Container', desc: 'Horizontal flex row spacing marker', defaults: { gap: '16px', align: 'center' } },
  { type: 'grid_layout', category: 'group', isGroup: false, label: 'Grid Layout', desc: 'Responsive CSS grid column preset', defaults: { columns: 3, gap: '18px' } },
  { type: 'divider', category: 'group', isGroup: false, label: 'Spacer / Divider', desc: 'Vertical spacing or subtle divider line', defaults: { height: '24px', line: true } },

  // ---- Navigation & Flow (7) ----
  { type: 'navbar', category: 'nav', isGroup: false, label: 'Navbar', desc: 'Brand title with page links', defaults: { brand: 'Architecture Studio', links: 'Home:home, 3D Tour:scene3d, Contact:contact', ctaText: 'Login', ctaTarget: 'login' } },
  { type: 'nav_link', category: 'nav', isGroup: false, label: 'Nav Link', desc: 'Single link routing to another page', defaults: { text: 'Explore 3D', target: 'scene3d' } },
  { type: 'scroll_transition', category: 'nav', isGroup: false, label: 'Scroll Transition', desc: 'How pages scroll & transition (smooth, snap, fade, parallax)', defaults: { mode: 'smooth', durationMs: 550, indicator: true } },
  { type: 'page_router', category: 'nav', isGroup: false, label: 'Page Router', desc: 'Client-side hash/history routing config', defaults: { mode: 'hash', defaultPage: 'home' } },
  { type: 'breadcrumb', category: 'nav', isGroup: false, label: 'Breadcrumb', desc: 'Shows current page hierarchy trail', defaults: { path: 'Home / 3D Experience' } },
  { type: 'tab_switcher', category: 'nav', isGroup: false, label: 'Tab Switcher', desc: 'Interactive sub-tab strip', defaults: { tabs: 'Overview, Floor Plans, Gallery' } },
  { type: 'back_to_top', category: 'nav', isGroup: false, label: 'Back to Top', desc: 'Floating scroll-to-top button', defaults: { label: '↑ Top' } },

  // ---- Content & Elements (10) ----
  { type: 'hero_banner', category: 'content', isGroup: false, label: 'Hero Banner', desc: 'Headline, subtitle, and primary call-to-action', defaults: { title: 'Interactive 3D Real Estate Experience', subtitle: 'Walk through buildings, inspect units, and explore 360° interiors directly in the browser.', buttonText: 'Open 3D View', buttonTarget: 'scene3d' } },
  { type: 'heading', category: 'content', isGroup: false, label: 'Heading', desc: 'Section heading (H1–H4)', defaults: { text: 'Featured Spaces', level: 'h2', align: 'left' } },
  { type: 'label_text', category: 'content', isGroup: false, label: 'Label / Text', desc: 'Paragraph copy or caption label', defaults: { text: 'Built visually from vertical nodes with separate editable HTML, CSS, and JS files.', variant: 'body' } },
  { type: 'button', category: 'content', isGroup: false, label: 'Button', desc: 'Interactive action button', defaults: { text: 'Explore Now', action: 'page', target: 'scene3d', style: 'primary' } },
  { type: 'image', category: 'content', isGroup: false, label: 'Image', desc: 'Responsive image element with caption', defaults: { src: '', alt: 'Architectural render preview', caption: '', radius: '12px' } },
  { type: 'video_player', category: 'content', isGroup: false, label: 'Video Player', desc: 'Embedded HTML5 video showcase', defaults: { src: '', poster: '', controls: true, loop: true } },
  { type: 'card', category: 'content', isGroup: false, label: 'Card', desc: 'Glass feature card with title, body & action', defaults: { title: '360° Interior Tour', body: 'Inspect every room with live material and color switching.', badge: 'Interactive', buttonText: 'Launch', target: 'scene3d' } },
  { type: 'badge', category: 'content', isGroup: false, label: 'Badge / Pill', desc: 'Compact status or feature pill', defaults: { text: 'WebGL Ready', tone: 'accent' } },
  { type: 'icon_list', category: 'content', isGroup: false, label: 'Icon List', desc: 'Vertical feature checklist', defaults: { items: 'Live 3D scene viewer, Unit floors & plans, 360° panorama editor, Exportable HTML/CSS/JS' } },
  { type: 'stats_counter', category: 'content', isGroup: false, label: 'Stats / KPI', desc: 'Highlight key numbers cleanly', defaults: { items: '4:Floors, 24:Units, 360°:Tours, 60fps:Target' } },

  // ---- Forms & Auth (7) ----
  { type: 'login_auth', category: 'auth', isGroup: false, label: 'Login / Auth', desc: 'Client-side starter login gate + optional API endpoint URL', defaults: { title: 'Client Portal Login', subtitle: 'Sign in to access the interactive 3D project.', demoUser: 'client@example.com', targetPage: 'home', apiUrl: '' } },
  { type: 'signup_form', category: 'auth', isGroup: false, label: 'Signup Form', desc: 'Account registration form block', defaults: { title: 'Create Account', buttonText: 'Register', targetPage: 'login' } },
  { type: 'contact_form', category: 'auth', isGroup: false, label: 'Contact Form', desc: 'Name, email, message inquiry form', defaults: { title: 'Request a Viewing', buttonText: 'Send Inquiry', successMsg: 'Thank you! Your inquiry was sent.' } },
  { type: 'text_input', category: 'auth', isGroup: false, label: 'Text Input', desc: 'Single labeled text field', defaults: { label: 'Your Name', placeholder: 'Enter name…', required: false } },
  { type: 'search_bar', category: 'auth', isGroup: false, label: 'Search Bar', desc: 'Live search bar widget', defaults: { placeholder: 'Search units, floors, or pages…' } },
  { type: 'toggle_switch', category: 'auth', isGroup: false, label: 'Toggle Switch', desc: 'Boolean preference switch', defaults: { label: 'Enable night mode preview', checked: false } },
  { type: 'select_dropdown', category: 'auth', isGroup: false, label: 'Dropdown Select', desc: 'Option picker control', defaults: { label: 'Floor Filter', options: 'All Floors, Ground Floor, Floor 1, Floor 2' } },

  // ---- 3D & Client HTML (4) ----
  { type: 'client_html', category: 'scene3d', isGroup: false, label: 'Client HTML (3D Scene)', desc: 'Embeds the exported Road Texture Agent 3D HTML page inside its own page or frame', defaults: { src: './client-3d.html', title: 'Interactive 3D Scene', height: '640px', allowFullscreen: true } },
  { type: 'scene_trigger', category: 'scene3d', isGroup: false, label: '3D Scene Trigger', desc: 'Button that sends a camera/preset command to the Client HTML iframe', defaults: { text: 'Focus Main Tower', command: 'focus_hero' } },
  { type: 'unit_explorer_link', category: 'scene3d', isGroup: false, label: 'Unit Explorer Link', desc: 'Shortcut card into Building Floors & Units', defaults: { title: 'Unit Explorer', subtitle: 'Browse availability, floor plans & pricing', target: 'scene3d' } },
  { type: 'tour_360_card', category: 'scene3d', isGroup: false, label: '360° Tour Card', desc: 'Highlights 360° interactive interior experience', defaults: { title: '360° Unit Panorama', subtitle: 'Drag to look around · Tab to edit materials', target: 'scene3d' } },

  // ---- Effects & Theme (6) ----
  { type: 'theme_preset', category: 'effects', isGroup: false, label: 'Theme Preset', desc: 'Global colors, font scale & mode (Dark Glass / Light / Coastal)', defaults: { preset: 'dark-glass', accent: '#34f5c5', secondary: '#38bdf8', radius: '14px' } },
  { type: 'glassmorphism', category: 'effects', isGroup: false, label: 'Glassmorphism', desc: 'Backdrop blur & frosted surface effect', defaults: { blur: '14px', opacity: 0.78 } },
  { type: 'parallax_scroll', category: 'effects', isGroup: false, label: 'Parallax Scroll', desc: 'Adds subtle vertical depth parallax on scroll', defaults: { speed: 0.25 } },
  { type: 'reveal_animation', category: 'effects', isGroup: false, label: 'Reveal Animation', desc: 'Animates sections on scroll into view', defaults: { style: 'fade-up', durationMs: 500 } },
  { type: 'hover_glow', category: 'effects', isGroup: false, label: 'Hover Glow', desc: 'Soft accent glow on interactive cards & buttons', defaults: { intensity: 0.35 } },
  { type: 'gradient_bg', category: 'effects', isGroup: false, label: 'Gradient Backdrop', desc: 'Radial ambient background glow', defaults: { colorA: '#0d2236', colorB: '#070e17' } },

  // ---- Data & Logic (5) ----
  { type: 'api_fetch', category: 'logic', isGroup: false, label: 'API Fetch', desc: 'Starter JSON fetch hook for dynamic content', defaults: { endpoint: '/api/client-object-types', label: 'Load Project Data' } },
  { type: 'local_state', category: 'logic', isGroup: false, label: 'Local State Store', desc: 'Persists user preferences/session in localStorage', defaults: { key: 'rta_webui_state' } },
  { type: 'conditional_gate', category: 'logic', isGroup: false, label: 'Auth Gate', desc: 'Protects a page behind the Login node session', defaults: { protectedSlug: 'scene3d', redirectSlug: 'login' } },
  { type: 'toast_notify', category: 'logic', isGroup: false, label: 'Toast Notification', desc: 'Show feedback messages on actions', defaults: { position: 'bottom-right' } },
  { type: 'event_trigger', category: 'logic', isGroup: false, label: 'Event Trigger', desc: 'Connects button click events to custom JS callbacks', defaults: { eventName: 'onProjectReady', logMsg: 'Event fired' } },
];

export const NODE_TYPE_MAP = Object.fromEntries(WEBUI_NODE_TYPES.map(n => [n.type, n]));

export function createNode(type, propsOverride = {}, parentId = null, idOverride = null) {
  const def = NODE_TYPE_MAP[type];
  if (!def) throw new Error(`Unknown Web UI node type: ${type}`);
  const id = idOverride || `${type}_${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    type: def.type,
    isGroup: !!def.isGroup,
    parentId,
    order: 0,
    x: 0,
    y: 0,
    props: { ...structuredClone(def.defaults), ...propsOverride },
  };
}

export const WEBUI_PRESETS = [
  {
    id: 'empty',
    name: 'Empty Canvas',
    styleTag: 'Blank',
    desc: 'Start completely blank with 0 nodes and build your layout from scratch.',
    colors: ['#0f172a', '#1e293b', '#64748b'],
    isEmpty: true,
  },
  {
    id: 'showcase',
    name: 'Real Estate Showcase',
    styleTag: 'Dark Glass',
    desc: 'Teal & cyan dark glassmorphism with Hero, 3D Scene, 360° Units, Login, and Contact.',
    colors: ['#070e17', '#0f253a', '#34f5c5'],
  },
  {
    id: 'luxury_gold',
    name: 'Luxury Gold Residences',
    styleTag: 'Obsidian & Gold',
    desc: 'Warm obsidian backdrop with champagne gold accents for flagship luxury towers.',
    colors: ['#0b0907', '#261d0e', '#eab308'],
  },
  {
    id: 'light_editorial',
    name: 'Minimal Light Editorial',
    styleTag: 'Daylight Clean',
    desc: 'Bright gallery-white surface with crisp navy typography and ocean-blue CTAs.',
    colors: ['#f8fafc', '#e2e8f0', '#0284c7'],
  },
  {
    id: 'cyber_neon',
    name: 'Neon Cyber Studio',
    styleTag: 'Neon Violet',
    desc: 'High-contrast midnight purple & neon magenta/cyan for bold futuristic 3D tours.',
    colors: ['#070510', '#2a1046', '#c084fc'],
  },
  {
    id: 'architect_warm',
    name: 'Warm Architect Studio',
    styleTag: 'Sandstone',
    desc: 'Warm architectural paper tones with terracotta accents for masterplan portfolios.',
    colors: ['#fbf6ee', '#efe4d2', '#c2410c'],
  },
  {
    id: 'portal',
    name: 'Client Portal (Login)',
    styleTag: 'Auth First',
    desc: 'Sign-in gateway leading straight into your interactive 3D masterplan & booking form.',
    colors: ['#08131f', '#102a43', '#38bdf8'],
  },
  {
    id: 'minimal',
    name: 'Minimal 3D Landing',
    styleTag: 'Fast Launch',
    desc: 'Streamlined two-page starter with a focused Hero banner and full-width 3D scene.',
    colors: ['#09121c', '#142b40', '#2dd4bf'],
  },
];

export function createWebUITemplate(templateId = 'showcase') {
  const nodes = [];
  const add = (type, props = {}, parent = null, id = null) => {
    const n = createNode(type, props, parent, id);
    n.order = nodes.filter(x => x.parentId === parent).length;
    nodes.push(n);
    return n;
  };

  if (templateId === 'empty') {
    return { id: 'empty', name: 'Empty Web UI', nodes: [] };
  }

  if (templateId === 'luxury_gold') {
    add('theme_preset', { preset: 'dark-glass', accent: '#eab308', secondary: '#f59e0b', radius: '10px' }, null, 'theme_1');
    add('gradient_bg', { colorA: '#2a1f0d', colorB: '#090806' }, null, 'grad_1');
    add('glassmorphism', { blur: '16px', opacity: 0.82 }, null, 'glass_1');
    add('scroll_transition', { mode: 'smooth', durationMs: 600, indicator: true }, null, 'scroll_1');
    add('reveal_animation', { style: 'fade-up', durationMs: 550 }, null, 'reveal_1');
    add('hover_glow', { intensity: 0.4 }, null, 'glow_1');

    const hdr = add('header_group', { title: 'Luxury Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'Aurelia Crown', links: 'Collection:home, 3D Masterplan:scene3d, Penthouses:units, Private Desk:contact', ctaText: 'Reserve', ctaTarget: 'contact' }, hdr.id, 'nav_1');

    const home = add('page_group', { title: 'Collection', slug: 'home', isHome: true }, null, 'grp_home');
    add('hero_banner', { title: 'Aurelia Crown Residences', subtitle: 'Bespoke waterfront penthouses with private sky terraces and live 3D walkthroughs.', buttonText: 'Explore 3D Masterplan', buttonTarget: 'scene3d' }, home.id, 'hero_1');
    add('stats_counter', { items: '42:Floors, 18:Penthouses, 360°:Marble Finishes, 24/7:Concierge' }, home.id, 'stats_1');
    add('card', { title: 'Bespoke Interior Materials', body: 'Switch between Calacatta marble, smoked oak, and brushed brass live inside the 360° unit viewer.', badge: 'Signature', buttonText: 'Inspect Units', target: 'units' }, home.id, 'card_1');

    const p3d = add('page_group', { title: '3D Masterplan', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('heading', { text: 'Interactive 3D Tower Experience', level: 'h2', align: 'left' }, p3d.id, 'hd_3d');
    add('client_html', { src: './client-3d.html', title: 'Aurelia 3D Scene', height: '620px', allowFullscreen: true }, p3d.id, 'client_html_1');

    const pUnits = add('page_group', { title: 'Penthouses', slug: 'units', isHome: false }, null, 'grp_units');
    add('tour_360_card', { title: 'Sky Penthouse · 360° Tour', subtitle: '410 m² · Panoramic Sea View · Live Finishes', target: 'scene3d' }, pUnits.id, 'tour_1');

    const pContact = add('page_group', { title: 'Private Desk', slug: 'contact', isHome: false }, null, 'grp_contact');
    add('contact_form', { title: 'Book a Private Presentation', buttonText: 'Request Invitation', successMsg: 'Your private advisor will reach out shortly.' }, pContact.id, 'cf_1');

    const ftr = add('footer_group', { title: 'Luxury Footer', copyright: '© 2026 Aurelia Crown Residences' }, null, 'grp_footer');
    add('back_to_top', { label: '↑ Back to Top' }, ftr.id, 'btt_1');
    return autoLayoutGraph({ id: 'luxury_gold', name: 'Luxury Gold Residences', nodes });
  }

  if (templateId === 'light_editorial') {
    add('theme_preset', { preset: 'light-editorial', accent: '#0284c7', secondary: '#0f172a', radius: '12px' }, null, 'theme_1');
    add('gradient_bg', { colorA: '#f8fafc', colorB: '#e2e8f0' }, null, 'grad_1');
    add('scroll_transition', { mode: 'smooth', durationMs: 480, indicator: true }, null, 'scroll_1');
    add('reveal_animation', { style: 'fade-up', durationMs: 420 }, null, 'reveal_1');

    const hdr = add('header_group', { title: 'Editorial Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'Nordic Living', links: 'Overview:home, 3D Model:scene3d, Specifications:specs, Contact:contact', ctaText: 'View 3D', ctaTarget: 'scene3d' }, hdr.id, 'nav_1');

    const home = add('page_group', { title: 'Overview', slug: 'home', isHome: true }, null, 'grp_home');
    add('hero_banner', { title: 'Daylight-First Urban Architecture', subtitle: 'Clean Scandinavian residences designed around natural light, courtyards, and open sightlines.', buttonText: 'Open Interactive Model', buttonTarget: 'scene3d' }, home.id, 'hero_1');
    add('stats_counter', { items: '94%:Daylight Score, 12:Courtyard Blocks, A+:Energy Class' }, home.id, 'stats_1');

    const p3d = add('page_group', { title: '3D Model', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('heading', { text: 'Interactive Masterplan', level: 'h2', align: 'left' }, p3d.id, 'hd_3d');
    add('client_html', { src: './client-3d.html', title: 'Nordic 3D Masterplan', height: '600px', allowFullscreen: true }, p3d.id, 'client_html_1');

    const pSpecs = add('page_group', { title: 'Specifications', slug: 'specs', isHome: false }, null, 'grp_specs');
    add('heading', { text: 'Architectural Highlights', level: 'h2', align: 'left' }, pSpecs.id, 'hd_specs');
    add('icon_list', { items: 'Triple-glazed acoustic facades, Timber-hybrid structural frame, Interactive floor & unit selector, 360° room finish preview' }, pSpecs.id, 'list_1');

    const pContact = add('page_group', { title: 'Contact', slug: 'contact', isHome: false }, null, 'grp_contact');
    add('contact_form', { title: 'Speak with the Studio', buttonText: 'Send Message', successMsg: 'Message sent to Nordic Living.' }, pContact.id, 'cf_1');

    const ftr = add('footer_group', { title: 'Editorial Footer', copyright: '© 2026 Nordic Living Architecture' }, null, 'grp_footer');
    add('label_text', { text: 'Minimal light editorial preset.', variant: 'muted' }, ftr.id, 'ft_lbl');
    return autoLayoutGraph({ id: 'light_editorial', name: 'Minimal Light Editorial', nodes });
  }

  if (templateId === 'cyber_neon') {
    add('theme_preset', { preset: 'dark-glass', accent: '#c084fc', secondary: '#22d3ee', radius: '16px' }, null, 'theme_1');
    add('gradient_bg', { colorA: '#2a1046', colorB: '#070510' }, null, 'grad_1');
    add('glassmorphism', { blur: '18px', opacity: 0.72 }, null, 'glass_1');
    add('hover_glow', { intensity: 0.55 }, null, 'glow_1');
    add('reveal_animation', { style: 'fade-up', durationMs: 450 }, null, 'reveal_1');

    const hdr = add('header_group', { title: 'Cyber Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'HYPERGRID 3D', links: 'Launchpad:home, Live Scene:scene3d, Access:login', ctaText: 'Enter Grid', ctaTarget: 'scene3d' }, hdr.id, 'nav_1');

    const home = add('page_group', { title: 'Launchpad', slug: 'home', isHome: true }, null, 'grp_home');
    add('hero_banner', { title: 'Real-Time Spatial Twin', subtitle: 'High-contrast WebGL environment with instant 360° material swaps and live camera paths.', buttonText: 'Boot 3D Viewport', buttonTarget: 'scene3d' }, home.id, 'hero_1');
    add('stats_counter', { items: '120Hz:Ready, 4K:PBR Maps, 360°:Depth AI' }, home.id, 'stats_1');
    add('tour_360_card', { title: 'Cyber Loft · 360° Material Lab', subtitle: 'Interactive depth-segmented surfaces', target: 'scene3d' }, home.id, 'tour_1');

    const p3d = add('page_group', { title: 'Live Scene', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('client_html', { src: './client-3d.html', title: 'Hypergrid 3D Viewport', height: '640px', allowFullscreen: true }, p3d.id, 'client_html_1');

    const pLogin = add('page_group', { title: 'Access', slug: 'login', isHome: false }, null, 'grp_login');
    add('login_auth', { title: 'Operator Login', subtitle: 'Authenticate to unlock private builds.', demoUser: 'ops@hypergrid.io', targetPage: 'scene3d', apiUrl: '' }, pLogin.id, 'login_1');

    const ftr = add('footer_group', { title: 'Cyber Footer', copyright: '© 2026 HYPERGRID 3D Studio' }, null, 'grp_footer');
    add('back_to_top', { label: '↑ Top' }, ftr.id, 'btt_1');
    return autoLayoutGraph({ id: 'cyber_neon', name: 'Neon Cyber Studio', nodes });
  }

  if (templateId === 'architect_warm') {
    add('theme_preset', { preset: 'light-editorial', accent: '#c2410c', secondary: '#b45309', radius: '10px' }, null, 'theme_1');
    add('gradient_bg', { colorA: '#fbf6ee', colorB: '#efe4d2' }, null, 'grad_1');
    add('scroll_transition', { mode: 'smooth', durationMs: 520, indicator: true }, null, 'scroll_1');

    const hdr = add('header_group', { title: 'Studio Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'Atelier Terracotta', links: 'Portfolio:home, 3D Walk:scene3d, Inquiry:contact', ctaText: 'Walk 3D', ctaTarget: 'scene3d' }, hdr.id, 'nav_1');

    const home = add('page_group', { title: 'Portfolio', slug: 'home', isHome: true }, null, 'grp_home');
    add('hero_banner', { title: 'Desert Courtyards & Crafted Stone', subtitle: 'Warm contemporary villas designed for Mediterranean and desert climates.', buttonText: 'Explore 3D Masterplan', buttonTarget: 'scene3d' }, home.id, 'hero_1');
    add('card', { title: 'Villa Mirage · Phase I', body: 'Shaded pergolas, travertine decks, and seamless indoor-outdoor transitions.', badge: 'Featured', buttonText: 'Open 3D Walk', target: 'scene3d' }, home.id, 'card_1');

    const p3d = add('page_group', { title: '3D Walk', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('client_html', { src: './client-3d.html', title: 'Atelier 3D Walkthrough', height: '620px', allowFullscreen: true }, p3d.id, 'client_html_1');

    const pContact = add('page_group', { title: 'Inquiry', slug: 'contact', isHome: false }, null, 'grp_contact');
    add('contact_form', { title: 'Commission & Sales Desk', buttonText: 'Submit Inquiry', successMsg: 'Thank you — Atelier Terracotta received your note.' }, pContact.id, 'cf_1');

    const ftr = add('footer_group', { title: 'Studio Footer', copyright: '© 2026 Atelier Terracotta' }, null, 'grp_footer');
    add('label_text', { text: 'Warm Sandstone Architectural Preset.', variant: 'muted' }, ftr.id, 'ft_lbl');
    return autoLayoutGraph({ id: 'architect_warm', name: 'Warm Architect Studio', nodes });
  }

  if (templateId === 'portal') {
    add('theme_preset', { preset: 'dark-glass', accent: '#38bdf8', secondary: '#34f5c5' }, null, 'theme_1');
    add('scroll_transition', { mode: 'smooth', durationMs: 500, indicator: true }, null, 'scroll_1');
    add('reveal_animation', { style: 'fade-up', durationMs: 450 }, null, 'reveal_1');
    const hdr = add('header_group', { title: 'Portal Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'Client Portal', links: 'Login:login, 3D Scene:scene3d, Contact:contact', ctaText: 'Open 3D', ctaTarget: 'scene3d' }, hdr.id, 'nav_1');

    const pLogin = add('page_group', { title: 'Login', slug: 'login', isHome: true }, null, 'grp_login');
    add('login_auth', { title: 'Client Sign In', subtitle: 'Use any email & password in demo mode or set your API endpoint.', demoUser: 'client@example.com', targetPage: 'scene3d', apiUrl: '' }, pLogin.id, 'login_1');

    const p3d = add('page_group', { title: '3D Experience', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('heading', { text: 'Interactive 3D Masterplan', level: 'h2', align: 'left' }, p3d.id, 'hd_3d');
    add('client_html', { src: './client-3d.html', title: 'Client 3D Scene', height: '600px', allowFullscreen: true }, p3d.id, 'client_html_1');
    add('unit_explorer_link', { title: 'Unit Explorer & 360° Tours', subtitle: 'Click a building in the 3D scene to inspect floors and interiors', target: 'scene3d' }, p3d.id, 'ue_1');

    const pContact = add('page_group', { title: 'Contact', slug: 'contact', isHome: false }, null, 'grp_contact');
    add('contact_form', { title: 'Schedule a Private Tour', buttonText: 'Send Request', successMsg: 'Request received!' }, pContact.id, 'cf_1');

    const ftr = add('footer_group', { title: 'Portal Footer', copyright: '© 2026 Road Texture Agent' }, null, 'grp_footer');
    add('label_text', { text: 'Exported as editable HTML, CSS, and JS files.', variant: 'muted' }, ftr.id, 'ft_lbl');
    return autoLayoutGraph({ id: 'portal', name: 'Client Portal with Login', nodes });
  }

  if (templateId === 'minimal') {
    add('theme_preset', { preset: 'dark-glass', accent: '#34f5c5', secondary: '#38bdf8' }, null, 'theme_1');
    const hdr = add('header_group', { title: 'Header', sticky: true }, null, 'grp_header');
    add('navbar', { brand: 'Project 3D', links: 'Home:home, 3D View:scene3d', ctaText: 'Launch', ctaTarget: 'scene3d' }, hdr.id, 'nav_1');

    const home = add('page_group', { title: 'Home', slug: 'home', isHome: true }, null, 'grp_home');
    add('hero_banner', { title: 'Explore Your Space in 3D', subtitle: 'Fast, interactive WebGL masterplan.', buttonText: 'Enter 3D Scene', buttonTarget: 'scene3d' }, home.id, 'hero_1');

    const p3d = add('page_group', { title: '3D Scene', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
    add('client_html', { src: './client-3d.html', title: 'Client 3D Scene', height: '620px', allowFullscreen: true }, p3d.id, 'client_html_1');

    const ftr = add('footer_group', { title: 'Footer', copyright: '© 2026 Road Texture Agent' }, null, 'grp_footer');
    add('label_text', { text: 'Powered by Road Texture Agent Web UI Builder.', variant: 'muted' }, ftr.id, 'ft_lbl');
    return autoLayoutGraph({ id: 'minimal', name: 'Minimal 3D Landing', nodes });
  }

  // Default: Real Estate Showcase
  add('theme_preset', { preset: 'dark-glass', accent: '#34f5c5', secondary: '#38bdf8' }, null, 'theme_1');
  add('glassmorphism', { blur: '14px', opacity: 0.78 }, null, 'glass_1');
  add('scroll_transition', { mode: 'smooth', durationMs: 550, indicator: true }, null, 'scroll_1');
  add('reveal_animation', { style: 'fade-up', durationMs: 500 }, null, 'reveal_1');
  add('hover_glow', { intensity: 0.35 }, null, 'glow_1');

  const hdr = add('header_group', { title: 'Site Header', sticky: true }, null, 'grp_header');
  add('navbar', { brand: 'Skyline Residences', links: 'Home:home, 3D Scene:scene3d, Units:units, Contact:contact', ctaText: 'Login', ctaTarget: 'login' }, hdr.id, 'nav_1');

  const home = add('page_group', { title: 'Home', slug: 'home', isHome: true }, null, 'grp_home');
  add('hero_banner', { title: 'Interactive 3D Real Estate Experience', subtitle: 'Walk through buildings, compare floor plans, and customize 360° interiors live.', buttonText: 'Open 3D Scene', buttonTarget: 'scene3d' }, home.id, 'hero_1');
  add('stats_counter', { items: '4:Floors, 24:Units, 360°:Interiors, 60fps:WebGL' }, home.id, 'stats_1');
  add('card', { title: '360° Interior Editor', body: 'Press Tab inside any unit panorama to pick furniture, walls, or floors and swap materials.', badge: 'New', buttonText: 'Preview 3D', target: 'scene3d' }, home.id, 'card_1');

  const p3d = add('page_group', { title: '3D Scene', slug: 'scene3d', isHome: false }, null, 'grp_scene3d');
  add('heading', { text: 'Live Client HTML (3D Scene)', level: 'h2', align: 'left' }, p3d.id, 'hd_3d');
  add('client_html', { src: './client-3d.html', title: 'Client 3D Scene', height: '620px', allowFullscreen: true }, p3d.id, 'client_html_1');

  const pUnits = add('page_group', { title: 'Units', slug: 'units', isHome: false }, null, 'grp_units');
  add('heading', { text: 'Available Residences', level: 'h2', align: 'left' }, pUnits.id, 'hd_units');
  add('tour_360_card', { title: 'Unit 101 · 360° Experience', subtitle: '118 m² · 3 Rooms · Live Material Editing', target: 'scene3d' }, pUnits.id, 'tour_1');
  add('icon_list', { items: 'Floor-by-floor cutaway explorer, Walk inside or 360° view, Real-time currency switcher, Standalone HTML/CSS/JS export' }, pUnits.id, 'list_1');

  const pLogin = add('page_group', { title: 'Login', slug: 'login', isHome: false }, null, 'grp_login');
  add('login_auth', { title: 'Client Portal Login', subtitle: 'Sign in with demo credentials or connect your API endpoint.', demoUser: 'client@example.com', targetPage: 'scene3d', apiUrl: '' }, pLogin.id, 'login_1');

  const pContact = add('page_group', { title: 'Contact', slug: 'contact', isHome: false }, null, 'grp_contact');
  add('contact_form', { title: 'Request a Private Viewing', buttonText: 'Send Inquiry', successMsg: 'Thank you! Our team will contact you shortly.' }, pContact.id, 'cf_1');

  const ftr = add('footer_group', { title: 'Site Footer', copyright: '© 2026 Skyline Residences · Built with Road Texture Agent' }, null, 'grp_footer');
  add('label_text', { text: 'Separate HTML, CSS, and JS files ready for customization.', variant: 'muted' }, ftr.id, 'ft_lbl');
  add('back_to_top', { label: '↑ Top' }, ftr.id, 'btt_1');

  return autoLayoutGraph({ id: 'showcase', name: 'Real Estate Showcase', nodes });
}

export function autoLayoutGraph(project) {
  const nodes = project.nodes.map(n => ({ ...n }));
  const topOrderRank = n => {
    if (n.type === 'header_group') return 1;
    if (n.type === 'page_group') return n.props?.isHome ? 2 : 3;
    if (n.type === 'section_group') return 4;
    if (n.type === 'modal_group') return 5;
    if (n.type === 'footer_group') return 6;
    if (NODE_TYPE_MAP[n.type]?.category === 'effects' || NODE_TYPE_MAP[n.type]?.category === 'logic' || n.type === 'scroll_transition' || n.type === 'page_router') return 0;
    return 3.5;
  };
  const topLevel = nodes
    .filter(n => !n.parentId)
    .sort((a, b) => topOrderRank(a) - topOrderRank(b) || (a.order ?? 0) - (b.order ?? 0));

  let y = 24;
  topLevel.forEach((n, idx) => {
    n.order = idx;
    n.x = 40;
    n.y = y;
    const children = nodes.filter(c => c.parentId === n.id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    let cy = y + 48;
    children.forEach((c, cidx) => {
      c.order = cidx;
      c.x = 68;
      c.y = cy;
      cy += 58;
    });
    y += n.isGroup ? Math.max(108, 64 + children.length * 58) + 22 : 76;
  });

  return { ...project, nodes };
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = s => String(s || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'page';

const PLACEHOLDER_SVG = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#17324a"/><stop offset="100%" stop-color="#0b1522"/></linearGradient></defs><rect width="800" height="420" fill="url(#g)"/><text x="400" y="216" fill="#7dd3fc" font-family="sans-serif" font-size="24" text-anchor="middle">Image Preview Placeholder</text></svg>'
);

function renderNodeHtml(n, pages) {
  const p = n.props || {};
  const idAttr = ` id="${esc(n.id)}"`;
  switch (n.type) {
    case 'navbar': {
      const links = String(p.links || '').split(',').map(s => s.trim()).filter(Boolean).map(item => {
        const [label, target] = item.includes(':') ? item.split(':').map(x => x.trim()) : [item, slugify(item)];
        return `<a href="#${esc(target)}" data-nav="${esc(target)}">${esc(label)}</a>`;
      }).join('');
      const cta = p.ctaText ? `<button class="btn primary nav-cta" data-nav="${esc(p.ctaTarget || 'home')}">${esc(p.ctaText)}</button>` : '';
      return `<nav${idAttr} class="wu-nav"><a class="wu-brand" href="#${esc(pages[0]?.props?.slug || 'home')}" data-nav="${esc(pages[0]?.props?.slug || 'home')}">${esc(p.brand || 'Website')}</a><div class="wu-nav-links">${links}</div>${cta}</nav>`;
    }
    case 'nav_link':
      return `<a${idAttr} class="wu-link" href="#${esc(p.target || 'home')}" data-nav="${esc(p.target || 'home')}">${esc(p.text || 'Link')}</a>`;
    case 'breadcrumb':
      return `<div${idAttr} class="wu-breadcrumb">${esc(p.path || 'Home')}</div>`;
    case 'tab_switcher': {
      const tabs = String(p.tabs || 'Overview, Details').split(',').map(s => s.trim()).filter(Boolean);
      return `<div${idAttr} class="wu-tabs">${tabs.map((t, i) => `<button type="button" class="${i === 0 ? 'active' : ''}" data-wu-tab>${esc(t)}</button>`).join('')}</div>`;
    }
    case 'back_to_top':
      return `<button${idAttr} type="button" class="wu-btt" data-wu-top>${esc(p.label || '↑ Top')}</button>`;
    case 'hero_banner':
      return `<section${idAttr} class="wu-hero wu-reveal"><h1>${esc(p.title || 'Welcome')}</h1><p>${esc(p.subtitle || '')}</p>${p.buttonText ? `<button type="button" class="btn primary" data-nav="${esc(p.buttonTarget || 'home')}">${esc(p.buttonText)}</button>` : ''}</section>`;
    case 'heading': {
      const tag = ['h1', 'h2', 'h3', 'h4'].includes(p.level) ? p.level : 'h2';
      return `<${tag}${idAttr} class="wu-heading" style="text-align:${esc(p.align || 'left')}">${esc(p.text || 'Heading')}</${tag}>`;
    }
    case 'label_text':
      return `<p${idAttr} class="wu-text wu-text-${esc(p.variant || 'body')}">${esc(p.text || '')}</p>`;
    case 'button':
      return `<button${idAttr} type="button" class="btn ${esc(p.style || 'primary')}" data-nav="${esc(p.target || 'home')}">${esc(p.text || 'Button')}</button>`;
    case 'image':
      return `<figure${idAttr} class="wu-figure wu-reveal"><img src="${esc(p.src || PLACEHOLDER_SVG)}" alt="${esc(p.alt || '')}" style="border-radius:${esc(p.radius || '12px')}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`;
    case 'video_player':
      return `<div${idAttr} class="wu-video"><video ${p.controls !== false ? 'controls' : ''} ${p.loop ? 'loop muted playsinline' : ''} ${p.src ? `src="${esc(p.src)}"` : ''}></video></div>`;
    case 'card':
      return `<article${idAttr} class="wu-card wu-reveal">${p.badge ? `<span class="wu-badge">${esc(p.badge)}</span>` : ''}<h3>${esc(p.title || 'Card')}</h3><p>${esc(p.body || '')}</p>${p.buttonText ? `<button type="button" class="btn secondary" data-nav="${esc(p.target || 'home')}">${esc(p.buttonText)}</button>` : ''}</article>`;
    case 'badge':
      return `<span${idAttr} class="wu-badge wu-badge-${esc(p.tone || 'accent')}">${esc(p.text || 'Badge')}</span>`;
    case 'icon_list': {
      const items = String(p.items || '').split(',').map(s => s.trim()).filter(Boolean);
      return `<ul${idAttr} class="wu-list wu-reveal">${items.map(i => `<li><span>✓</span>${esc(i)}</li>`).join('')}</ul>`;
    }
    case 'stats_counter': {
      const items = String(p.items || '').split(',').map(s => s.trim()).filter(Boolean).map(pair => {
        const [val, lbl] = pair.includes(':') ? pair.split(':').map(x => x.trim()) : [pair, ''];
        return `<div class="wu-stat"><strong>${esc(val)}</strong><span>${esc(lbl)}</span></div>`;
      }).join('');
      return `<div${idAttr} class="wu-stats wu-reveal">${items}</div>`;
    }
    case 'login_auth':
      return `<section${idAttr} class="wu-card wu-auth wu-reveal" data-auth-target="${esc(p.targetPage || 'home')}" data-auth-api="${esc(p.apiUrl || '')}"><h2>${esc(p.title || 'Login')}</h2><p class="wu-muted">${esc(p.subtitle || '')}</p><form class="wu-form" data-wu-login><label>Email<input type="email" name="email" placeholder="${esc(p.demoUser || 'client@example.com')}" required></label><label>Password<input type="password" name="password" placeholder="••••••••" required></label><button type="submit" class="btn primary">Sign In</button><p class="wu-auth-msg" role="status"></p></form></section>`;
    case 'signup_form':
      return `<section${idAttr} class="wu-card wu-auth"><h2>${esc(p.title || 'Sign Up')}</h2><form class="wu-form" data-wu-toast="Account created (demo)!"><label>Full Name<input type="text" required></label><label>Email<input type="email" required></label><label>Password<input type="password" required></label><button type="submit" class="btn primary">${esc(p.buttonText || 'Register')}</button></form></section>`;
    case 'contact_form':
      return `<section${idAttr} class="wu-card wu-reveal"><h2>${esc(p.title || 'Contact')}</h2><form class="wu-form" data-wu-toast="${esc(p.successMsg || 'Sent!')}"><label>Name<input type="text" required placeholder="Your name"></label><label>Email<input type="email" required placeholder="you@example.com"></label><label>Message<textarea rows="3" required placeholder="How can we help?"></textarea></label><button type="submit" class="btn primary">${esc(p.buttonText || 'Send')}</button></form></section>`;
    case 'text_input':
      return `<label${idAttr} class="wu-field">${esc(p.label || 'Input')}<input type="text" placeholder="${esc(p.placeholder || '')}" ${p.required ? 'required' : ''}></label>`;
    case 'search_bar':
      return `<div${idAttr} class="wu-search"><input type="search" placeholder="${esc(p.placeholder || 'Search…')}"></div>`;
    case 'toggle_switch':
      return `<label${idAttr} class="wu-toggle"><input type="checkbox" ${p.checked ? 'checked' : ''}><span>${esc(p.label || 'Toggle')}</span></label>`;
    case 'select_dropdown': {
      const opts = String(p.options || '').split(',').map(s => s.trim()).filter(Boolean);
      return `<label${idAttr} class="wu-field">${esc(p.label || 'Select')}<select>${opts.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`;
    }
    case 'client_html':
      return `<section${idAttr} class="wu-client-html wu-reveal"><div class="wu-client-bar"><strong>${esc(p.title || 'Interactive 3D Scene')}</strong><span>${esc(p.src || './client-3d.html')}</span></div><div class="wu-client-frame" style="height:${esc(p.height || '520px')}"><iframe src="${esc(p.src || './client-3d.html')}" title="${esc(p.title || 'Client 3D Scene')}" ${p.allowFullscreen ? 'allowfullscreen' : ''}></iframe><div class="wu-client-fallback">Attach exported <code>client-3d.html</code> next to <code>index.html</code> to load the live 3D scene here.</div></div></section>`;
    case 'scene_trigger':
      return `<button${idAttr} type="button" class="btn secondary" data-scene-cmd="${esc(p.command || 'focus_hero')}">${esc(p.text || 'Scene Command')}</button>`;
    case 'unit_explorer_link':
    case 'tour_360_card':
      return `<article${idAttr} class="wu-card wu-accent-card wu-reveal"><span class="wu-badge">${n.type === 'tour_360_card' ? '360° Experience' : 'Floors & Units'}</span><h3>${esc(p.title || 'Explore')}</h3><p>${esc(p.subtitle || '')}</p><button type="button" class="btn primary" data-nav="${esc(p.target || 'scene3d')}">Open in 3D</button></article>`;
    case 'divider':
      return `<div${idAttr} class="${p.line ? 'wu-divider' : 'wu-spacer'}" style="height:${esc(p.height || '24px')}"></div>`;
    default:
      return '';
  }
}

export function compileWebUI(project) {
  const nodes = project.nodes || [];
  const themeNode = nodes.find(n => n.type === 'theme_preset');
  const glassNode = nodes.find(n => n.type === 'glassmorphism');
  const scrollNode = nodes.find(n => n.type === 'scroll_transition');
  const glowNode = nodes.find(n => n.type === 'hover_glow');
  const gradNode = nodes.find(n => n.type === 'gradient_bg');
  const revealNode = nodes.find(n => n.type === 'reveal_animation');
  const preset = themeNode?.props?.preset || 'dark-glass';
  const isLight = preset === 'light-editorial';
  const accent = themeNode?.props?.accent || '#34f5c5';
  const secondary = themeNode?.props?.secondary || '#38bdf8';
  const radius = themeNode?.props?.radius || '14px';
  const blur = glassNode?.props?.blur || '14px';
  const scrollMode = scrollNode?.props?.mode || 'smooth';
  const glowAlpha = glowNode?.props?.intensity ?? 0.3;
  const bgA = gradNode?.props?.colorA || (isLight ? '#f4f7fb' : '#0f253a');
  const bgB = gradNode?.props?.colorB || (isLight ? '#e9eef5' : '#070e17');

  const sortedTop = nodes.filter(n => !n.parentId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const childrenOf = id => nodes.filter(n => n.parentId === id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const pages = sortedTop.filter(n => n.type === 'page_group');
  const headers = sortedTop.filter(n => n.type === 'header_group');
  const footers = sortedTop.filter(n => n.type === 'footer_group');
  const headerHtml = headers.map(h => `<header class="wu-header${h.props?.sticky ? ' sticky' : ''}" data-wu-node="${esc(h.id)}">${childrenOf(h.id).map(c => renderNodeHtml(c, pages)).join('\n  ')}</header>`).join('\n');
  const footerHtml = footers.map(f => `<footer class="wu-footer" data-wu-node="${esc(f.id)}">${childrenOf(f.id).map(c => renderNodeHtml(c, pages)).join('\n  ')}<p class="wu-muted">${esc(f.props?.copyright || '')}</p></footer>`).join('\n');
  const pagesHtml = pages.map(pg => {
    const slug = slugify(pg.props?.slug || pg.props?.title);
    const body = childrenOf(pg.id).map(c => renderNodeHtml(c, pages)).join('\n    ');
    return `  <section class="wu-page${pg.props?.isHome ? ' is-home' : ''}" id="page-${esc(slug)}" data-wu-node="${esc(pg.id)}" data-page="${esc(slug)}" data-title="${esc(pg.props?.title || slug)}">\n    ${body}\n  </section>`;
  }).join('\n');

  const html = `<!doctype html>
<html lang="en" data-theme="${esc(preset)}" data-scroll="${esc(scrollMode)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(project.name || 'Web UI Project')}</title>
  <link rel="stylesheet" href="./styles.css">
</head>
<body>
${headerHtml}
<main class="wu-main">
${pagesHtml}
</main>
${footerHtml}
<div id="wuToast" class="wu-toast" role="status" hidden></div>
<script src="./app.js"></script>
</body>
</html>
`;

  const css = `/* Generated by Road Texture Agent — Web UI Node Builder */
:root {
  --wu-accent: ${accent};
  --wu-secondary: ${secondary};
  --wu-bg: ${isLight ? '#f4f7fb' : '#070e17'};
  --wu-surface: ${isLight ? 'rgba(255,255,255,0.82)' : `rgba(12,22,34,${glassNode?.props?.opacity ?? 0.78})`};
  --wu-ink: ${isLight ? '#0f172a' : '#eaf2f9'};
  --wu-muted: ${isLight ? '#475569' : '#94a3b8'};
  --wu-line: ${isLight ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.2)'};
  --wu-radius: ${radius};
  --wu-blur: ${blur};
}
* { box-sizing: border-box; }
html { scroll-behavior: ${scrollMode === 'smooth' || scrollMode === 'snap' ? 'smooth' : 'auto'}; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  color: var(--wu-ink);
  background: radial-gradient(circle at 75% 15%, ${bgA} 0%, ${bgB} 68%);
  min-height: 100vh;
}
.wu-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 24px;
  background: var(--wu-surface);
  border-bottom: 1px solid var(--wu-line);
  backdrop-filter: blur(var(--wu-blur));
  z-index: 20;
}
.wu-header.sticky { position: sticky; top: 0; }
.wu-nav { display: flex; align-items: center; gap: 18px; width: 100%; flex-wrap: wrap; }
.wu-brand { font-weight: 700; font-size: 16px; color: var(--wu-accent); text-decoration: none; margin-right: auto; }
.wu-nav-links { display: flex; gap: 14px; flex-wrap: wrap; }
.wu-nav-links a, .wu-link { color: var(--wu-ink); text-decoration: none; font-size: 13.5px; opacity: 0.85; }
.wu-nav-links a:hover, .wu-nav-links a.active { color: var(--wu-accent); opacity: 1; }
.wu-main { max-width: 1120px; margin: 0 auto; padding: 28px 20px 56px; }
.wu-page { display: flex; flex-direction: column; gap: 20px; padding: 22px 0 42px; border-bottom: 1px dashed var(--wu-line); }
.wu-page:last-child { border-bottom: 0; }
.wu-hero {
  padding: 56px 32px; border-radius: var(--wu-radius);
  background: var(--wu-surface); border: 1px solid var(--wu-line);
  backdrop-filter: blur(var(--wu-blur)); text-align: center;
}
.wu-hero h1 { margin: 0 0 12px; font-size: clamp(26px, 4vw, 44px); }
.wu-hero p { margin: 0 auto 22px; max-width: 640px; color: var(--wu-muted); font-size: 15.5px; line-height: 1.55; }
.wu-card {
  padding: 22px; border-radius: var(--wu-radius);
  background: var(--wu-surface); border: 1px solid var(--wu-line);
  backdrop-filter: blur(var(--wu-blur)); transition: transform .22s ease, box-shadow .22s ease, border-color .22s ease;
}
.wu-card:hover { transform: translateY(-2px); border-color: var(--wu-accent); box-shadow: 0 12px 34px rgba(52,245,197,${glowAlpha}); }
.wu-accent-card { border-color: var(--wu-secondary); }
.wu-badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; background: rgba(56,189,248,.18); color: var(--wu-secondary); border: 1px solid rgba(56,189,248,.4); }
.btn { padding: 10px 18px; border-radius: 10px; font: inherit; font-weight: 600; cursor: pointer; border: 1px solid var(--wu-line); background: var(--wu-surface); color: var(--wu-ink); }
.btn.primary { background: var(--wu-accent); color: ${isLight ? '#ffffff' : '#06211c'}; border-color: transparent; }
.btn.secondary { border-color: var(--wu-secondary); color: var(--wu-secondary); }
.wu-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; }
.wu-stat { padding: 18px; border-radius: var(--wu-radius); background: var(--wu-surface); border: 1px solid var(--wu-line); text-align: center; }
.wu-stat strong { display: block; font-size: 26px; color: var(--wu-accent); }
.wu-stat span { font-size: 12px; color: var(--wu-muted); text-transform: uppercase; letter-spacing: .06em; }
.wu-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.wu-list li { display: flex; gap: 10px; align-items: center; padding: 10px 14px; border-radius: 10px; background: var(--wu-surface); border: 1px solid var(--wu-line); }
.wu-list span { color: var(--wu-accent); font-weight: 700; }
.wu-form { display: grid; gap: 12px; max-width: 440px; }
.wu-form label, .wu-field { display: grid; gap: 5px; font-size: 13px; color: var(--wu-muted); }
.wu-form input, .wu-form textarea, .wu-field input, .wu-field select, .wu-search input { padding: 10px 12px; border-radius: 9px; border: 1px solid var(--wu-line); background: rgba(0,0,0,.18); color: var(--wu-ink); font: inherit; }
.wu-client-html { border-radius: var(--wu-radius); overflow: hidden; border: 1px solid var(--wu-secondary); background: #060d15; }
.wu-client-bar { display: flex; justify-content: space-between; align-items: center; padding: 10px 14px; font-size: 12px; background: rgba(15,23,42,.9); color: var(--wu-secondary); }
.wu-client-frame { position: relative; width: 100%; }
.wu-client-frame iframe { width: 100%; height: 100%; border: 0; position: relative; z-index: 2; background: transparent; }
.wu-client-fallback { position: absolute; inset: 0; display: grid; place-items: center; padding: 24px; text-align: center; color: var(--wu-muted); font-size: 13px; z-index: 1; }
.wu-figure { margin: 0; }
.wu-figure img { width: 100%; max-height: 420px; object-fit: cover; display: block; }
.wu-divider { border-bottom: 1px solid var(--wu-line); }
.wu-muted { color: var(--wu-muted); font-size: 13px; }
.wu-footer { padding: 24px; text-align: center; border-top: 1px solid var(--wu-line); background: var(--wu-surface); display: grid; gap: 8px; justify-items: center; }
.wu-toast { position: fixed; bottom: 20px; right: 20px; padding: 12px 16px; border-radius: 10px; background: #0f2538; color: #fff; border: 1px solid var(--wu-accent); box-shadow: 0 12px 30px rgba(0,0,0,.45); z-index: 50; }
${revealNode ? `.wu-reveal { animation: wuReveal ${revealNode.props?.durationMs || 500}ms ease both; } @keyframes wuReveal { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }` : ''}
@media (max-width: 700px) { .wu-header { padding: 10px 14px; } .wu-hero { padding: 36px 18px; } }
`;

  const js = `// Generated by Road Texture Agent — Web UI Node Builder
(() => {
  const showToast = (msg) => {
    const el = document.getElementById('wuToast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => { el.hidden = true; }, 3200);
  };

  const goToPage = (slug) => {
    const target = document.getElementById('page-' + slug);
    if (target) {
      target.scrollIntoView({ behavior: '${scrollMode === 'instant' ? 'auto' : 'smooth'}', block: 'start' });
      document.querySelectorAll('.wu-nav-links a').forEach(a => a.classList.toggle('active', a.dataset.nav === slug));
      history.replaceState?.(null, '', '#' + slug);
    } else {
      showToast('Page not found: ' + slug);
    }
  };

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { e.preventDefault(); goToPage(nav.dataset.nav); return; }
    if (e.target.closest('[data-wu-top]')) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const cmd = e.target.closest('[data-scene-cmd]');
    if (cmd) {
      const iframe = document.querySelector('.wu-client-frame iframe');
      iframe?.contentWindow?.postMessage({ type: 'rta-command', command: cmd.dataset.sceneCmd }, '*');
      showToast('Sent 3D command: ' + cmd.dataset.sceneCmd);
    }
    const tab = e.target.closest('[data-wu-tab]');
    if (tab) {
      tab.parentElement.querySelectorAll('[data-wu-tab]').forEach(b => b.classList.toggle('active', b === tab));
    }
  });

  document.querySelectorAll('[data-wu-login]').forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const box = form.closest('[data-auth-target]');
      const target = box?.dataset.authTarget || 'home';
      const api = box?.dataset.authApi || '';
      const email = form.email.value.trim();
      const msg = form.querySelector('.wu-auth-msg');
      if (api) {
        try {
          const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: form.password.value }) });
          if (!r.ok) throw new Error('Sign in failed (' + r.status + ')');
        } catch (err) {
          if (msg) msg.textContent = err.message;
          return;
        }
      }
      try { localStorage.setItem('rta_webui_user', email); } catch {}
      if (msg) msg.textContent = 'Signed in as ' + email;
      showToast('Welcome, ' + email);
      goToPage(target);
    });
  });

  document.querySelectorAll('[data-wu-toast]').forEach(form => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      showToast(form.dataset.wuToast || 'Submitted!');
      form.reset();
    });
  });
})();
`;

  const nodeIdList = JSON.stringify(nodes.map(n => n.id));
  const nodeLabelMap = JSON.stringify(Object.fromEntries(nodes.map(n => [n.id, NODE_TYPE_MAP[n.type]?.label || n.type])));
  const previewBridge = `<style>
body.wu-pick-active, body.wu-pick-active * { cursor: crosshair !important; }
[data-wu-node], main [id], footer [id] { scroll-margin-top: 84px; }
#wuSelOverlay, #wuHoverOverlay {
  position: absolute; pointer-events: none; z-index: 40; border-radius: 6px; box-sizing: border-box;
}
#wuSelOverlay {
  border: 2px solid #34f5c5;
  box-shadow: 0 0 0 2px rgba(52,245,197,.28), inset 0 0 0 1px rgba(52,245,197,.35);
  background: rgba(52,245,197,.07);
}
#wuSelOverlay span, #wuHoverOverlay span {
  position: absolute; top: -22px; left: -2px; padding: 2px 7px; border-radius: 4px 4px 4px 0;
  font: 700 10.5px/1.3 system-ui, sans-serif; white-space: nowrap; letter-spacing: .03em;
}
#wuSelOverlay span { background: #34f5c5; color: #04211b; }
#wuHoverOverlay {
  border: 2px dashed #38bdf8;
  background: rgba(56,189,248,.08);
  z-index: 45;
}
#wuHoverOverlay span { background: #38bdf8; color: #031926; }
</style>
<script>
(() => {
  const knownIds = new Set(${nodeIdList});
  const labels = ${nodeLabelMap};
  const selBox = document.createElement('div'); selBox.id = 'wuSelOverlay'; selBox.hidden = true;
  const selTag = document.createElement('span'); selBox.appendChild(selTag);
  const hovBox = document.createElement('div'); hovBox.id = 'wuHoverOverlay'; hovBox.hidden = true;
  const hovTag = document.createElement('span'); hovBox.appendChild(hovTag);
  document.body.appendChild(selBox); document.body.appendChild(hovBox);

  let activeNodeId = null, showOutline = true, pickMode = false;

  const findEl = (nodeId) => {
    if (!nodeId) return null;
    return document.querySelector('[data-wu-node="' + CSS.escape(nodeId) + '"]') || document.getElementById(nodeId);
  };
  const nodeIdOf = (el) => {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const dn = cur.getAttribute && cur.getAttribute('data-wu-node');
      if (dn && knownIds.has(dn)) return dn;
      if (cur.id && knownIds.has(cur.id)) return cur.id;
      cur = cur.parentElement;
    }
    return null;
  };
  const isPinned = (el) => {
    let cur = el;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const pos = getComputedStyle(cur).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
      cur = cur.parentElement;
    }
    return false;
  };
  const placeBox = (box, tag, el, nodeId) => {
    if (!el || !nodeId) { box.hidden = true; return; }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) { box.hidden = true; return; }
    const pinned = isPinned(el);
    box.hidden = false;
    box.style.position = pinned ? 'fixed' : 'absolute';
    box.style.zIndex = pinned ? '9999' : '40';
    box.style.left = ((pinned ? r.left : r.left + window.scrollX) - 2) + 'px';
    box.style.top = ((pinned ? r.top : r.top + window.scrollY) - 2) + 'px';
    box.style.width = (r.width + 4) + 'px';
    box.style.height = (r.height + 4) + 'px';
    tag.textContent = (labels[nodeId] || 'Node') + ' · #' + nodeId;
    tag.style.top = (pinned && r.top < 26) ? '2px' : '-22px';
  };
  const refreshSel = () => {
    if (!showOutline || !activeNodeId) { selBox.hidden = true; return; }
    placeBox(selBox, selTag, findEl(activeNodeId), activeNodeId);
  };

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'wu-highlight') {
      activeNodeId = d.nodeId || null;
      if (typeof d.showOutline === 'boolean') showOutline = d.showOutline;
      const el = findEl(activeNodeId);
      if (el && d.scroll !== false) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(refreshSel, 160);
        setTimeout(refreshSel, 420);
      }
      refreshSel();
    } else if (d.type === 'wu-pick-mode') {
      pickMode = !!d.enabled;
      document.body.classList.toggle('wu-pick-active', pickMode);
      if (!pickMode) hovBox.hidden = true;
    }
  });

  window.addEventListener('resize', refreshSel);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(refreshSel).observe(document.body);
  }

  document.addEventListener('pointermove', (e) => {
    if (!pickMode) return;
    const nid = nodeIdOf(e.target);
    if (!nid) { hovBox.hidden = true; return; }
    placeBox(hovBox, hovTag, findEl(nid), nid);
  }, true);

  document.addEventListener('click', (e) => {
    if (!pickMode) return;
    const nid = nodeIdOf(e.target);
    if (!nid) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    activeNodeId = nid;
    refreshSel();
    window.parent?.postMessage({ type: 'wu-picked', nodeId: nid }, '*');
  }, true);
})();
</script>`;

  const previewHtml = html
    .replace('<link rel="stylesheet" href="./styles.css">', `<style>\n${css}\n</style>`)
    .replace('<script src="./app.js"></script>', `<script>\n${js}\n</script>\n${previewBridge}`);

  return { html, css, js, previewHtml };
}

export function analyzeWebUI(project) {
  const issues = [];
  const nodes = project.nodes || [];
  if (!nodes.length) return issues;
  const groups = nodes.filter(n => n.isGroup);
  const pages = groups.filter(n => n.type === 'page_group');
  const slugs = new Set(pages.map(p => slugify(p.props?.slug || p.props?.title)));
  const top = nodes.filter(n => !n.parentId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  // 1) Duplicate node IDs
  const seen = new Set();
  for (const n of nodes) {
    if (seen.has(n.id)) {
      issues.push({
        id: `dup_${n.id}_${issues.length}`,
        severity: 'error',
        code: 'duplicate_id',
        nodeId: n.id,
        title: `Duplicate node ID: "${n.id}"`,
        solution: 'Assign a unique ID to the duplicate node so CSS/JS selectors and links stay unambiguous.',
        fix: (proj) => {
          const used = new Set();
          const next = proj.nodes.map(x => {
            if (!used.has(x.id)) { used.add(x.id); return x; }
            const nid = `${x.type}_${Math.random().toString(36).slice(2, 7)}`;
            used.add(nid);
            return { ...x, id: nid };
          });
          return autoLayoutGraph({ ...proj, nodes: next });
        },
      });
    }
    seen.add(n.id);
  }

  // 2) Missing Home page
  if (!pages.some(p => p.props?.isHome)) {
    issues.push({
      id: 'missing_home',
      severity: 'error',
      code: 'missing_home_page',
      nodeId: pages[0]?.id || null,
      title: 'No Home page is defined',
      solution: pages.length
        ? `Mark "${pages[0].props?.title || pages[0].id}" as the Home page and move it to the top of the flow.`
        : 'Create a "Home" Page Group node at the top of the vertical stack.',
      fix: (proj) => {
        const next = proj.nodes.map(n => ({ ...n, props: { ...n.props } }));
        const pgs = next.filter(n => n.type === 'page_group');
        if (pgs.length) { pgs[0].props.isHome = true; }
        else { const hp = createNode('page_group', { title: 'Home', slug: 'home', isHome: true }, null, 'grp_home'); next.unshift(hp); }
        return autoLayoutGraph({ ...proj, nodes: next });
      },
    });
  }

  // 3) Orphan content nodes outside any group
  const orphans = nodes.filter(n => !n.parentId && !n.isGroup && !['effects', 'logic'].includes(NODE_TYPE_MAP[n.type]?.category) && !['scroll_transition', 'page_router'].includes(n.type));
  for (const o of orphans) {
    issues.push({
      id: `orphan_${o.id}`,
      severity: 'error',
      code: 'orphan_element',
      nodeId: o.id,
      title: `"${NODE_TYPE_MAP[o.type]?.label || o.type}" is not inside any Page/Header/Footer group`,
      solution: 'Move this node inside the Home Page group and rearrange the vertical flow.',
      fix: (proj) => {
        const next = proj.nodes.map(n => ({ ...n }));
        let targetPg = next.find(n => n.type === 'page_group' && n.props?.isHome) || next.find(n => n.type === 'page_group');
        if (!targetPg) { targetPg = createNode('page_group', { title: 'Home', slug: 'home', isHome: true }, null, 'grp_home'); next.unshift(targetPg); }
        const item = next.find(n => n.id === o.id);
        if (item) { item.parentId = targetPg.id; item.order = next.filter(c => c.parentId === targetPg.id).length; }
        return autoLayoutGraph({ ...proj, nodes: next });
      },
    });
  }

  // 4) Client HTML node not inside its own Page group
  for (const n of nodes.filter(x => x.type === 'client_html')) {
    const parent = groups.find(g => g.id === n.parentId);
    if (!parent || parent.type !== 'page_group') {
      issues.push({
        id: `client_page_${n.id}`,
        severity: 'error',
        code: 'client_html_no_page',
        nodeId: n.id,
        title: 'Client HTML (3D Scene) node should live in its own Page group',
        solution: 'Wrap this Client HTML node in a dedicated "3D Scene" Page Group and rearrange nodes vertically.',
        fix: (proj) => {
          const next = proj.nodes.map(x => ({ ...x }));
          const pg = createNode('page_group', { title: '3D Scene', slug: 'scene3d', isHome: false }, null, 'grp_scene3d_' + Math.random().toString(36).slice(2, 5));
          next.push(pg);
          const item = next.find(x => x.id === n.id);
          if (item) { item.parentId = pg.id; item.order = 0; }
          return autoLayoutGraph({ ...proj, nodes: next });
        },
      });
    }
  }

  // 5) Broken button / nav target links
  for (const n of nodes) {
    const tgt = n.props?.target || n.props?.buttonTarget || n.props?.targetPage;
    if (!tgt || ['api_fetch', 'scene_trigger'].includes(n.type)) continue;
    if (!slugs.has(slugify(tgt))) {
      issues.push({
        id: `broken_link_${n.id}`,
        severity: 'error',
        code: 'broken_link',
        nodeId: n.id,
        title: `Broken link target "#${tgt}" on ${NODE_TYPE_MAP[n.type]?.label || n.type}`,
        solution: `Point it to an existing page ("${pages[0]?.props?.slug || 'home'}") so visitors never hit a dead link.`,
        fix: (proj) => {
          const fb = proj.nodes.find(p => p.type === 'page_group')?.props?.slug || 'home';
          const next = proj.nodes.map(x => {
            if (x.id !== n.id) return x;
            const props = { ...x.props };
            if ('target' in props) props.target = fb;
            if ('buttonTarget' in props) props.buttonTarget = fb;
            if ('targetPage' in props) props.targetPage = fb;
            return { ...x, props };
          });
          return autoLayoutGraph({ ...proj, nodes: next });
        },
      });
    }
  }

  // 6) Header not first / Footer not last (warning)
  const hdrIdx = top.findIndex(n => n.type === 'header_group');
  const firstPgIdx = top.findIndex(n => n.type === 'page_group');
  if (hdrIdx >= 0 && firstPgIdx >= 0 && hdrIdx > firstPgIdx) {
    issues.push({
      id: 'header_order',
      severity: 'warning',
      code: 'header_not_top',
      nodeId: top[hdrIdx].id,
      title: 'Header Group is placed below a Page Group',
      solution: 'Rearrange nodes vertically so the Header Group sits above all pages.',
      fix: (proj) => autoLayoutGraph(proj),
    });
  }
  const ftrIdx = top.findIndex(n => n.type === 'footer_group');
  if (ftrIdx >= 0 && ftrIdx < top.length - 1) {
    issues.push({
      id: 'footer_order',
      severity: 'warning',
      code: 'footer_not_bottom',
      nodeId: top[ftrIdx].id,
      title: 'Footer Group is not at the bottom of the vertical stack',
      solution: 'Rearrange nodes vertically so the Footer Group sits at the bottom.',
      fix: (proj) => autoLayoutGraph(proj),
    });
  }

  // 7) Missing scroll transition with multiple pages (warning)
  if (pages.length > 1 && !nodes.some(n => n.type === 'scroll_transition')) {
    issues.push({
      id: 'missing_scroll',
      severity: 'warning',
      code: 'no_scroll_transition',
      nodeId: null,
      title: 'Multiple pages exist without a Scroll Transition node',
      solution: 'Insert a smooth Scroll Transition node at the top of the flow for polished page navigation.',
      fix: (proj) => autoLayoutGraph({ ...proj, nodes: [createNode('scroll_transition', { mode: 'smooth', durationMs: 550, indicator: true }), ...proj.nodes] }),
    });
  }

  // 8) Missing Theme Preset (warning)
  if (!nodes.some(n => n.type === 'theme_preset')) {
    issues.push({
      id: 'missing_theme',
      severity: 'warning',
      code: 'missing_theme',
      nodeId: null,
      title: 'No Theme Preset node configured',
      solution: 'Add a Dark Glass Theme Preset node so colors and radius stay consistent across pages.',
      fix: (proj) => autoLayoutGraph({ ...proj, nodes: [createNode('theme_preset', { preset: 'dark-glass', accent: '#34f5c5', secondary: '#38bdf8' }), ...proj.nodes] }),
    });
  }

  // 9) Empty group nodes (warning)
  for (const g of groups) {
    if (!nodes.some(c => c.parentId === g.id)) {
      issues.push({
        id: `empty_grp_${g.id}`,
        severity: 'warning',
        code: 'empty_group',
        nodeId: g.id,
        title: `Group "${g.props?.title || g.id}" has no child nodes`,
        solution: 'Insert a starter Heading / Label node inside this group and re-align vertically.',
        fix: (proj) => autoLayoutGraph({ ...proj, nodes: [...proj.nodes, createNode('heading', { text: g.props?.title || 'Section', level: 'h2' }, g.id)] }),
      });
    }
  }

  return issues;
}
