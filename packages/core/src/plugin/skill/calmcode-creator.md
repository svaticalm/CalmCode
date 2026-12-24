# Create a CalmCode skill

When the user says «создай скилл», «сделай навык», "create a skill" or asks to update one, implement the reusable workflow in the current workspace using file tools. Reply in the user's language.

1. Infer the trigger, inputs, desired result and checks from the request and conversation. Ask only for essential missing details. Inspect existing skills for overlap. Update an existing one only when requested. Preserve unrelated edits.
2. Default to project scope at .opencode/skills/<slug>/SKILL.md in the project root. For an explicitly global skill use the active global OpenCode configuration directory's skills/<slug>/SKILL.md. Resolve its actual path before writing. Do not edit built-in virtual skills. Use a short lowercase ASCII slug with single hyphens, no path separators, dot segments or Windows device names. Check for collisions and symlinks before writing.
3. Write UTF-8 Markdown with YAML front matter. Replace the sample values. Quote and escape the description. Keep the name identical to the folder.

~~~markdown
---
name: review-diff
description: "Use when asked to review uncommitted changes for regressions."
---

Inspect the changed paths and their callers. Report reproducible failures with file and line evidence. List tests actually run.
~~~

4. Give concrete decision rules, tool choices, stopping conditions, verification and expected output. Keep secrets and personal session data out. Put large references beside the skill only when needed. Do not install dependencies, run untrusted scripts, expand permissions or publish anything as part of skill creation.
5. Read the file back, verify the front matter and nonempty instructions, then check discovery with the available skill list if supported. Distinguish a written file from a verified registered skill. Give the user the path, scope and one realistic example prompt. When editing, explain the change briefly.
