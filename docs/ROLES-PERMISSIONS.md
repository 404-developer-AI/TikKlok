# Roles and permissions

How access works in a new application: each permission is a checkbox, a set of
checkboxes is a role, and a role is given to a user or to a group.

## Concepts

| Term | Meaning |
|---|---|
| **Permission** | One thing a user may do, such as "Edit customers". A checkbox in the role editor. |
| **Role** | A named set of permissions, such as "Technician". |
| **Group** | A named set of users, such as "Helpdesk team". A group can hold roles. |
| **User** | Gets the roles given directly and the roles of every group they are in. |

**Effective permissions of a user** = the union of all permissions of all their roles
(direct and through groups). Permissions only add up; there is no "deny".

```
User ──* UserRole ──> Role ──* RolePermission (key)
User ──* GroupMember ──> Group ──* GroupRole ──> Role
```

## Permission catalog

All permissions live in **one list in code**, not in the database. Each entry has:

| Field | Example | Note |
|---|---|---|
| `key` | `customers.edit` | Stable, stored in the database, never renamed once released |
| `group` | `Customers` | Heading in the role editor |
| `label` | `Edit customers` | Checkbox text |
| `description` | `Change the name and details of a customer.` | One line under the checkbox |
| `requires` | `["customers.view"]` | Permissions that must be on as well |

```ts
export const PERMISSIONS = [
  { key: "customers.view",   group: "Customers", label: "View customers",   description: "The customer list and details.", requires: [] },
  { key: "customers.create", group: "Customers", label: "Create customers", description: "Add a new customer.",            requires: ["customers.view"] },
  { key: "customers.edit",   group: "Customers", label: "Edit customers",   description: "Change a customer.",              requires: ["customers.view"] },
  { key: "customers.delete", group: "Customers", label: "Delete customers", description: "Delete a customer and its data.", requires: ["customers.view"] },
  { key: "users.manage",     group: "Administration", label: "Manage users", description: "Create, change and remove users.", requires: [] },
  { key: "roles.manage",     group: "Administration", label: "Manage roles", description: "Create and change roles.",          requires: [] },
  { key: "groups.manage",    group: "Administration", label: "Manage groups", description: "Create groups and their members.", requires: [] },
  { key: "audit.view",       group: "Administration", label: "View audit log", description: "Who did what and when.",          requires: [] },
] as const;
```

Key naming: `<area>.<action>`, with actions such as `view`, `create`, `edit`, `delete`, `run`, `approve`, `manage`.

## Roles

- **Built-in roles** are defined in code and cannot be changed or deleted, only copied:
  - **Admin**: every permission.
  - **Standard** (e.g. Technician): the daily work, nothing under Administration.
  - **Read-only**: every `*.view` outside Administration.
  - On every start the app writes their permissions from code to the database.
- **Custom roles** hold exactly the permissions an admin ticked.
  A permission added in a later release is **off** in every custom role until an admin turns it on.
- A key the code no longer knows is ignored.

## Role editor (UI)

- List of roles with name, description, "Built-in" or "Custom", and the number of users.
- Editing a role shows all permissions **grouped by `group`**, each as a checkbox with label and description.
- Per group a "Select all" checkbox (with a mixed state when only some are on).
- Ticking a permission also ticks what it `requires`; unticking a required one unticks what depends on it.
- Built-in roles are shown read-only with a "Copy" button.
- Assigning: on the user page and on the group page, a multi-select of roles.
- On the user page, show the **effective permissions** and where each one comes from (direct or which group).

## Rules (enforced on the server)

1. **Check on every request**, in the API and again in the service method. The UI hiding a button is never the check.
2. Read permissions from the database (cached a few seconds), **never from the cookie or token**.
3. On save, the server refuses a role whose `requires` are not met and keys that are not in the catalog.
4. **No escalation**: nobody creates, changes or gives a role, or adds a user to a group, with a permission they do not hold themselves.
5. Only an admin gives the Admin role or changes an admin. The last admin cannot be removed or demoted.
6. A change to a role, a group or a membership takes effect at once: clear the cache and reload open sessions of the users concerned.
7. Every change to roles, groups, memberships and permissions is written to the audit log (who, what, before → after).

## Database

| Table | Columns | Note |
|---|---|---|
| `roles` | `id`, `name` (unique), `description`, `is_built_in` | |
| `role_permissions` | `role_id`, `permission` | Primary key on both; deleted with the role |
| `groups` | `id`, `name` (unique), `description` | |
| `group_members` | `group_id`, `user_id` | |
| `group_roles` | `group_id`, `role_id` | |
| `user_roles` | `user_id`, `role_id` | Direct assignment |

Effective permissions in one query:

```sql
SELECT DISTINCT rp.permission
FROM role_permissions rp
WHERE rp.role_id IN (
    SELECT role_id FROM user_roles WHERE user_id = @userId
    UNION
    SELECT gr.role_id FROM group_roles gr
    JOIN group_members gm ON gm.group_id = gr.group_id
    WHERE gm.user_id = @userId
);
```

## Optional: scope (what a user may act on)

When users should see only part of the data (certain customers or locations), keep that separate from roles:

- **Roles say *what*** a user may do; **groups say *where***.
- A group gives "all customers" (also future ones) or a list of included customers, minus excluded ones.
- The scope of a user is the union of their groups; every query filters on it.
- Admin-wide permissions (Administration) count only for a user whose scope is everything.
