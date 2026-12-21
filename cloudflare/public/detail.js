const categoryLabels = {
  ai: "LLMs & MODELS",
  agents: "MCP, PROMPTS & AGENT TOOLS",
  onion: "ONION SERVICES & TOR",
  security: "CYBERSECURITY: ATTACK & DEFENSE",
  marketing: "DIGITAL MARKETING",
  privacy: "PRIVACY",
  blockchain: "BLOCKCHAIN",
  workshops: "WORKSHOPS",
};
const topicLooks = {
  ai: "topic-ai", agents: "topic-ai", onion: "topic-privacy", security: "topic-defense",
  marketing: "topic-marketing", privacy: "topic-privacy", blockchain: "topic-crypto",
  workshops: "topic-workshops",
};
const body = document.body;
const themeToggle = document.querySelector("#theme-toggle");
let theme = "day";
try {
  theme = localStorage.getItem("hunger-strike-theme") || "day";
} catch {
  theme = "day";
}

function applyTheme(next) {
  const night = next === "night";
  body.classList.toggle("night-theme", night);
  themeToggle.setAttribute("aria-pressed", String(night));
  themeToggle.textContent = night ? "☼ Day mood" : "☾ Night mood";
  document.querySelector('meta[name="theme-color"]').content = night ? "#101710" : "#f5f4ef";
  try {
    localStorage.setItem("hunger-strike-theme", night ? "night" : "day");
  } catch {
    // Theme changes still work for browsers that disable local storage.
  }
}

applyTheme(theme);
themeToggle.addEventListener("click", () => {
  applyTheme(body.classList.contains("night-theme") ? "day" : "night");
});

function addParagraphs(container, text) {
  container.replaceChildren(...text.split(/\n\s*\n/).map((part) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = part.trim();
    return paragraph;
  }).filter((paragraph) => paragraph.textContent));
}

function makeStoryCard(post) {
  const link = document.createElement("a");
  link.className = "detail-story-card";
  link.href = `/posts/${encodeURIComponent(post.id)}`;
  const meta = document.createElement("span");
  meta.className = "detail-card-meta";
  meta.textContent = categoryLabels[post.category] || "FIELD NOTE";
  const title = document.createElement("h3");
  title.textContent = post.title;
  const excerpt = document.createElement("p");
  excerpt.textContent = post.excerpt;
  const action = document.createElement("span");
  action.className = "detail-card-action";
  action.textContent = "Read the full story ↗";
  link.append(meta, title, excerpt, action);
  return link;
}

function makeResourceCard(resource) {
  const card = document.createElement("a");
  card.className = "detail-resource-card";
  card.href = resource.fileUrl || resource.url;
  if (card.href.startsWith("https://")) {
    card.target = "_blank";
    card.rel = "noopener noreferrer";
  }
  if (resource.fileUrl) card.download = "";
  const meta = document.createElement("span");
  meta.className = "detail-card-meta";
  meta.textContent = resource.source || "LEARNING RESOURCE";
  const title = document.createElement("h3");
  title.textContent = resource.title;
  const description = document.createElement("p");
  description.textContent = resource.description;
  const action = document.createElement("span");
  action.className = "detail-card-action";
  action.textContent = resource.fileUrl ? "Download file ↗" : "Open resource ↗";
  card.append(meta, title, description, action);
  return card;
}

function pageNumber() {
  const value = Number(new URLSearchParams(location.search).get("page") || "1");
  return Number.isInteger(value) && value > 0 ? value : 1;
}

function renderPagination(container, currentPage, pageCount, basePath) {
  container.hidden = pageCount <= 1;
  container.replaceChildren();
  if (pageCount <= 1) return;
  const addPage = (label, page, disabled = false, current = false) => {
    if (disabled) {
      const span = document.createElement("span");
      span.className = "is-disabled";
      span.textContent = label;
      container.append(span);
      return;
    }
    const link = document.createElement("a");
    link.href = `${basePath}?page=${page}`;
    link.textContent = label;
    if (current) {
      link.className = "is-current";
      link.setAttribute("aria-current", "page");
    }
    container.append(link);
  };
  addPage("← Previous", currentPage - 1, currentPage === 1);
  for (let page = 1; page <= pageCount; page += 1) addPage(String(page), page, false, page === currentPage);
  addPage("Next →", currentPage + 1, currentPage === pageCount);
}

async function loadTopic() {
  const category = decodeURIComponent(location.pathname.slice("/topics/".length));
  const response = await fetch(`/api/public/topics/${encodeURIComponent(category)}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("This topic could not be found.");
  const data = await response.json();
  const topic = data.topics[0];
  if (!topic) throw new Error("This topic could not be found.");
  document.title = `${topic.title} — Hunger Strike`;
  document.querySelector('meta[name="description"]').content = topic.description;
  document.querySelector("#topic-kicker").textContent = `${categoryLabels[category] || "TOPIC"} / FIELD GUIDE`;
  document.querySelector("#topic-title").textContent = topic.title;
  document.querySelector("#topic-description").textContent = topic.description;

  const posts = data.posts;
  const postsGrid = document.querySelector("#topic-posts");
  const empty = document.querySelector("#topic-empty");
  const perPage = 6;
  const count = Math.ceil(posts.length / perPage);
  const requestedPage = pageNumber();
  const currentPage = Math.min(requestedPage, Math.max(count, 1));
  const slice = posts.slice((currentPage - 1) * perPage, currentPage * perPage);
  postsGrid.replaceChildren(...slice.map(makeStoryCard));
  empty.hidden = posts.length > 0;
  renderPagination(document.querySelector("#topic-pagination"), currentPage, count, `/topics/${encodeURIComponent(category)}`);

  const resources = document.querySelector("#topic-resources");
  resources.replaceChildren(...data.resources.map(makeResourceCard));
  document.querySelector("#resources-empty").hidden = data.resources.length > 0;
}

async function loadPost() {
  const id = decodeURIComponent(location.pathname.slice("/posts/".length));
  const response = await fetch(`/api/public/posts/${encodeURIComponent(id)}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("This story could not be found or is no longer published.");
  const { post } = await response.json();
  document.title = `${post.title} — Hunger Strike`;
  document.querySelector('meta[name="description"]').content = post.excerpt;
  document.querySelector("#post-category").textContent = `${categoryLabels[post.category] || "FIELD NOTE"} / FIELD NOTE`;
  document.querySelector("#post-title").textContent = post.title;
  document.querySelector("#post-excerpt").textContent = post.excerpt;
  addParagraphs(document.querySelector("#post-body"), post.body);
  const topicLink = `/topics/${encodeURIComponent(post.category)}`;
  const backLink = document.querySelector("#post-back-link");
  backLink.href = topicLink;
  backLink.textContent = `← ${categoryLabels[post.category] || "TOPIC"}`;
  document.querySelector("#post-topic-link").href = topicLink;
  document.querySelector("#post-topic-link").textContent = "More from this topic";
  const relatedResponse = await fetch(`/api/public/topics/${encodeURIComponent(post.category)}`, { headers: { Accept: "application/json" } });
  if (!relatedResponse.ok) return;
  const related = await relatedResponse.json();
  const others = related.posts.filter((item) => item.id !== post.id).slice(0, 3);
  document.querySelector("#related-posts").replaceChildren(...others.map(makeStoryCard));
  document.querySelector(".related-section").hidden = others.length === 0;
}

async function init() {
  const error = document.createElement("p");
  error.className = "detail-empty";
  try {
    if (body.dataset.page === "topic") await loadTopic();
    else await loadPost();
  } catch (reason) {
    error.textContent = reason.message || "This page could not be loaded.";
    document.querySelector("#detail-main").append(error);
    document.title = "Page unavailable — Hunger Strike";
  }
}

init();
