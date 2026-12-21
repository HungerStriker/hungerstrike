CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL COLLATE NOCASE UNIQUE,
  description TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT '✳',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS posts_status_published_idx ON posts(status, published_at);

CREATE TABLE IF NOT EXISTS resources (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT,
  goals TEXT NOT NULL DEFAULT '[]',
  tier TEXT NOT NULL DEFAULT 'community',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'unsubscribed')),
  consent_at TEXT NOT NULL,
  email_verified_at TEXT,
  email_opt_in INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS subscribers_status_idx ON subscribers(status);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin', 'subscriber')),
  identity_id INTEGER NOT NULL,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS email_challenges (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS email_challenges_expiry_idx ON email_challenges(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT NOT NULL,
  key_hash TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  window_started_at TEXT NOT NULL,
  PRIMARY KEY (bucket, key_hash)
);

INSERT OR IGNORE INTO topics (id, category, title, description, icon, position, created_at) VALUES
('ai', 'ai', 'LLMs & models', 'Understand language models, compare capabilities, and learn their limits.', '✳', 0, '2026-01-01T00:00:00Z'),
('agents', 'agents', 'MCP, prompts & agent tools', 'Explore MCP, prompts, skills, modes, and tools with people in control.', '⎇', 1, '2026-01-01T00:00:00Z'),
('onion', 'onion', 'Onion services & Tor', 'Learn how Tor and onion services support private, reachable services.', '⌁', 2, '2026-01-01T00:00:00Z'),
('security', 'security', 'Cybersecurity: attack & defense', 'Study threat concepts and practical defenses in authorized environments.', '◈', 3, '2026-01-01T00:00:00Z'),
('marketing', 'marketing', 'Digital marketing', 'Reach audiences with useful content, clear measurement, and respect for privacy.', '↗', 4, '2026-01-01T00:00:00Z'),
('privacy', 'privacy', 'Privacy', 'Make informed choices about data, tracking, identity, and digital rights.', '◇', 5, '2026-01-01T00:00:00Z'),
('blockchain', 'blockchain', 'Blockchain', 'Explore distributed ledgers, smart contracts, and their real-world trade-offs.', '₿', 6, '2026-01-01T00:00:00Z'),
('workshops', 'workshops', 'Workshops', 'Practice through guided, consent-based labs and collaborative projects.', '✦', 7, '2026-01-01T00:00:00Z');

INSERT OR IGNORE INTO posts (id, category, title, excerpt, body, status, created_at, updated_at, published_at) VALUES
('starter-1', 'ai', 'LLMs: what the model is actually doing.', 'A plain-language introduction to language models, context, tokens, and why confident output can still be wrong.', 'A large language model generates text by predicting likely continuations from its input and learned parameters. It does not automatically know whether a response is true, current, or relevant.\n\nThe prompt and available context shape the answer. Check important claims against reliable sources, avoid sharing confidential information, and treat model output as a draft rather than an authority.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-2', 'ai', 'Choosing a model is about the job, not the hype.', 'Compare models by capability, context, latency, cost, privacy, and how well they handle your real tasks.', 'Start by describing the task and what a good result looks like. Compare a small set of models on representative examples, then review accuracy, consistency, response time, context limits, cost, and data-handling terms.\n\nA larger or newer model is not automatically the right choice. Keep a person responsible for important decisions and do not send sensitive data to a service unless its privacy terms allow it.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-3', 'agents', 'A useful prompt is clear about the work.', 'Give a model context, a specific task, constraints, and a way to check the result.', 'A practical prompt states the goal, the relevant context, constraints, and the format you need. For complex work, break the task into steps and ask for uncertainties instead of encouraging guesses.\n\nTry a few representative inputs, compare outputs, and revise based on what failed. Prompts can improve consistency, but they do not guarantee correctness or replace review.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-4', 'agents', 'MCP: a shared way to connect models and tools.', 'Learn the Model Context Protocol’s client-server idea and why tool access needs deliberate approval.', 'The Model Context Protocol (MCP) describes a way for AI applications to connect with servers that expose tools and context. Think about what data a server can read, what actions its tools can take, and who operates it before connecting.\n\nUse trusted servers, grant only the access needed, review actions with real-world effects, and never pass credentials or private data into a connection you do not trust.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-5', 'agents', 'Skills, modes, and tools are different things.', 'A field guide to reusable instructions, interaction modes, and the capabilities an agent can invoke.', 'A skill is a reusable set of instructions or workflow guidance. A mode changes how an application interacts with you—for example, whether it answers, plans, or asks before proceeding. A tool is a capability such as reading a file, searching, or changing something in another system.\n\nNames and behavior vary between products. Check the actual permissions and data access, keep tools limited to what the task needs, and require confirmation before consequential actions.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-6', 'ai', 'Hermes models: a name worth exploring.', 'An introduction to Nous Research’s Hermes family of language models and how to assess a model for your own tasks.', 'Hermes is a family name used by Nous Research for language models and related releases. Model versions differ, so check the specific model card, license, context limits, and intended use before choosing one.\n\nCompare it with other models on your own representative prompts. Check factual quality, tool-use behavior, latency, hardware needs, and privacy requirements rather than assuming a model name guarantees a particular capability.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-7', 'ai', 'NVIDIA in the LLM ecosystem.', 'A practical overview of NVIDIA’s role in model development, inference hardware, and deployment tools.', 'NVIDIA participates in the AI ecosystem through computing hardware, model releases, and software for training and inference. These are different parts of the stack: a model is not the same thing as the hardware or runtime used to serve it.\n\nWhen comparing options, identify the exact model and license, required hardware, deployment costs, and where prompts and outputs are processed. Test against your real workload before committing.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-8', 'agents', 'GitHub Copilot for coding: assistant, not autopilot.', 'Where coding assistants can help—and why developers still need to review generated code, tests, and permissions.', 'GitHub Copilot is a coding assistant that can suggest code and help developers work through programming tasks. Its features and available models vary by product and plan, so check current product documentation and organizational settings.\n\nTreat suggestions as untrusted drafts: inspect changes, run appropriate tests, review dependencies and licenses, and never approve access to repositories or tools without understanding what they can read or change.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-9', 'onion', 'Onion services: private by design, not magic.', 'A beginner-friendly look at how Tor onion services work and the limits to understand.', 'Tor onion services let people reach a service through the Tor network without publishing its ordinary network location. They can support privacy and access, but they do not automatically make every part of a service safe.\n\nLearn from Tor Project documentation, keep software maintained, and think carefully about the information a service may reveal. Privacy is a system-wide practice.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
('starter-10', 'security', 'Learn both sides of security—responsibly.', 'Understand threat models and defensive thinking without testing systems you do not own.', 'Security teams study how systems can fail so they can reduce risk. That learning belongs in authorized environments: your own lab, a purpose-built training range, or a program whose rules you have read and follow.\n\nStart with threat modeling, secure configuration, updates, backups, and incident readiness. Never probe or disrupt another person’s systems without explicit permission.', 'published', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

INSERT OR IGNORE INTO resources (id, category, title, description, url, file_name, source, created_at) VALUES
('hermes-models', 'ai', 'Hermes models', 'Model and release details for Nous Research’s Hermes model family.', 'https://nousresearch.com/', '', 'Nous Research', '2026-01-01T00:00:00Z'),
('nvidia-ai', 'ai', 'NVIDIA AI models and tools', 'Official NVIDIA AI resources for models, inference, and deployment.', 'https://www.nvidia.com/en-us/ai/', '', 'NVIDIA', '2026-01-01T00:00:00Z'),
('github-copilot', 'agents', 'GitHub Copilot for coding', 'Official product information and documentation for GitHub’s coding assistant.', 'https://github.com/features/copilot', '', 'GitHub', '2026-01-01T00:00:00Z'),
('agent-mcp-spec', 'agents', 'Model Context Protocol', 'The protocol overview for connecting AI applications with tools and context.', 'https://modelcontextprotocol.io/introduction', '', 'MCP documentation', '2026-01-01T00:00:00Z'),
('tor-onion-services', 'onion', 'Tor onion services', 'Official Tor Project documentation for understanding onion services.', 'https://community.torproject.org/onion-services/', '', 'Tor Project', '2026-01-01T00:00:00Z'),
('cyber-owasp', 'security', 'OWASP Top 10', 'Learn common application security risks and how defenders reduce them.', 'https://owasp.org/www-project-top-ten/', '', 'OWASP', '2026-01-01T00:00:00Z'),
('privacy-tor', 'privacy', 'Tor Project support', 'Practical privacy and safety guidance from the Tor Project.', 'https://support.torproject.org/', '', 'Tor Project', '2026-01-01T00:00:00Z');

INSERT OR IGNORE INTO settings (key, value) VALUES
('site:announcement', 'AI, privacy, and security—learn with curiosity and care.'),
('site:hero_eyebrow', 'Your guide to the tools shaping our digital lives'),
('site:hero_title_first', 'Curious minds'),
('site:hero_title_second', 'build better futures.'),
('site:hero_intro', 'Explore LLMs and models, prompts, MCP, agent skills, modes and tools—alongside Tor, cybersecurity, marketing, privacy, blockchain, and workshops.'),
('site:newsletter_title_first', 'Good things are'),
('site:newsletter_title_second', 'worth sharing.'),
('site:newsletter_intro', 'Join a curious community exploring LLMs, models, MCP, prompts, agent skills, modes, and tools—plus Tor, cybersecurity, privacy, marketing, blockchain, and workshops.'),
('site:about', 'Hunger Strike is an independent learning community focused on LLMs and models, prompts, MCP, agent skills, modes and tools, Tor and onion services, cybersecurity, digital marketing, privacy, blockchain, and practical workshops. We teach with care, respect, and clear authorization.'),
('social:linkedin', 'https://www.linkedin.com/'),
('social:youtube', 'https://www.youtube.com/'),
('social:instagram', 'https://www.instagram.com/'),
('social:x', 'https://x.com/');
