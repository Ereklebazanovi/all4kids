"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, ChevronDown, ChevronRight, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  countProductsInCategories,
  createCategory,
  deleteCategory,
  getAllCategories,
  getCategoryRequests,
  renameCategory,
  setCategoryImage,
  setCategoryRequestStatus,
  type CategoryRequestPage,
  type CategoryRequestCursor,
} from "@/services/categories";
import ImageUploader from "@/components/ImageUploader";
import LoadError from "@/components/ui/LoadError";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { buildCategoryTree, type CategoryNode } from "@/lib/taxonomy";
import { PanelHeading } from "@/components/panel/PanelShell";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  SectionHeading,
  Skeleton,
} from "@/components/ui/Surface";
import { formatDate } from "@/lib/format";
import { actionError, withTimeout } from "@/lib/action";
import type { Category, CategoryRequest } from "@/types";

/**
 * კატეგორიებისა და მოთხოვნების წამოღება, მდგომარეობის შეხების გარეშე.
 *
 * კომპონენტს გარეთ დგას სწორედ იმიტომ, რომ `setState` არ შეიცავს: ეფექტს
 * მხოლოდ მონაცემის მოტანა სჭირდება, ხოლო ჩაწერა უკვე პასუხის callback-ში
 * ხდება.
 */
async function fetchCategoryData(): Promise<[Category[], CategoryRequestPage]> {
  return Promise.all([getAllCategories(), getCategoryRequests()]);
}

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [requests, setRequests] = useState<CategoryRequest[]>([]);
  const [requestCursor, setRequestCursor] = useState<CategoryRequestCursor>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  /* რომელი კატეგორია ელოდება წაშლის დადასტურებას, შვილებთან ერთად:
     მშობლის წაშლა მთელ ტოტს შლის და ფანჯარამ ეს უნდა თქვას. */
  const [deleting, setDeleting] = useState<{
    node: Category;
    children: Category[];
  } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  /* რომელ მოთხოვნას ამუშავებს ადმინი ახლა. ღილაკი დაჭერისთანავე ითიშება:
     ორჯერ დაჭერა ერთსა და იმავე კატეგორიას ორჯერ შექმნიდა. */
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  // ახალი კატეგორიის ფორმა
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState("");
  const [newKind, setNewKind] = useState<"product" | "service">("product");
  const [saving, setSaving] = useState(false);

  /** პასუხის ჩაწერა. ჩატვირთვაც და ყოველი ცვლილების შემდგომი განახლებაც აქ მოდის. */
  const apply = useCallback(
    ([all, list]: [Category[], CategoryRequestPage]) => {
      setCategories(all);
      setRequests(list.requests);
      setRequestCursor(list.cursor);
      setLoadFailed(false);
      setLoading(false);
    },
    []
  );

  /* ცვლილების შემდეგ სიის თავიდან წაკითხვა: შექმნა, გადარქმევა, წაშლა და
     მოთხოვნაზე პასუხი ყველა ამას იძახებს. */
  const reload = useCallback(async () => {
    apply(await fetchCategoryData());
  }, [apply]);

  /* პირველი ჩატვირთვა. `reload`-ის ნაცვლად აქ თავად მოთხოვნა დგას და
     ჩაწერა callback-ში ხდება: ეფექტიდან ისეთი ფუნქციის გამოძახება,
     რომელიც `setState`-ს შეიცავს, ზედმეტი რენდერის რისკია და
     `react-hooks/set-state-in-effect` სწორედ მას აჩერებს. */
  useEffect(() => {
    let alive = true;
    fetchCategoryData().then((data) => {
      if (alive) apply(data);
    }).catch(() => { if (alive) { setLoadFailed(true); setLoading(false); } });
    return () => {
      alive = false;
    };
  }, [apply]);

  const tree = buildCategoryTree(categories);
  const roots = categories.filter((item) => item.parentId === null);

  function toggle(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError("");
    const name = newName.trim();
    if (name.length < 2) {
      setError("კატეგორიის სახელი ძალიან მოკლეა.");
      return;
    }

    setSaving(true);
    try {
      const parentId = newParent || null;
      // ქვე-კატეგორია მშობლის ტიპს იმემკვიდრეობს
      const parent = roots.find((item) => item.id === parentId);
      await createCategory({
        name,
        parentId,
        kind: parent ? parent.kind : newKind,
      });
      setNewName("");
      await reload();
    } catch {
      setError("კატეგორიის შექმნა ვერ მოხერხდა.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRename(category: Category) {
    const name = editingName.trim();
    if (name.length < 2) return;
    setError("");
    try {
      await withTimeout(renameCategory(category.id, name));
      setEditingId(null);
      await reload();
    } catch (caught) {
      setError(actionError(caught));
    }
  }

  /**
   * განყოფილების გარეკანი.
   *
   * ჩაწერა `/api/admin/categories/cover`-ზე გადის და არა პირდაპირ
   * Firestore-ში: მთავარი გვერდი ქეშირებულია, ანუ ჩაწერას
   * `refreshCatalog()` უნდა მოჰყვეს, ის კი მხოლოდ სერვერზე მუშაობს.
   * ამის გარეშე ადმინი ფოტოს ატვირთავდა, გვერდზე ძველს დაინახავდა და
   * იფიქრებდა, რომ ატვირთვა არ მუშაობს.
   */
  async function handleCover(category: Category, publicId: string) {
    setError("");
    try {
      await setCategoryImage(category.id, publicId);
      await reload();
    } catch {
      setError("გარეკანი ვერ შეინახა. სცადეთ ხელახლა.");
    }
  }

  async function handleDelete(node: Category, children: Category[]) {
    const ids = [node.id, ...children.map((item) => item.id)];
    let inUse: number;
    try {
      inUse = await withTimeout(countProductsInCategories(ids));
    } catch (caught) {
      setError(actionError(caught));
      return;
    }
    if (inUse > 0) {
      setError(
        `„${node.name}" ვერ წაიშლება: ${inUse} პროდუქტი ან სერვისი ამ კატეგორიაშია. ` +
          "ჯერ გადაიტანეთ პროდუქტები და სერვისები სხვა კატეგორიაში."
      );
      return;
    }
    /* პროდუქტების შემოწმება ფანჯრამდე და არა მის შემდეგ: ადმინს
       უშედეგო დადასტურება არ უნდა ვაჭერინოთ. */
    setError("");
    setDeleting({ node, children });
  }

  async function confirmDelete(node: Category) {
    setDeleteBusy(true);
    setError("");
    try {
      await withTimeout(deleteCategory(node.id));
      setDeleting(null);
      await reload();
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function resolveRequest(
    request: CategoryRequest,
    status: "approved" | "rejected"
  ) {
    setResolvingId(request.id);
    setError("");
    try {
      if (status === "approved") {
        /* მშობელი ცალსახად ამბობს, რომელ ხეშია. მისი გარეშე ვენდორის მითითებას
           ვენდობით, და მხოლოდ ბოლოს, ძველ მოთხოვნებზე, რჩება პროდუქტი. */
        const parent = roots.find((item) => item.id === request.parentCategoryId);
        await withTimeout(
          createCategory({
            name: request.suggestedName,
            parentId: request.parentCategoryId,
            kind: parent?.kind ?? request.kind ?? "product",
          })
        );
      }
      await withTimeout(setCategoryRequestStatus(request.id, status));
      await reload();
    } catch (caught) {
      setError(actionError(caught));
    } finally {
      setResolvingId(null);
    }
  }

  async function showMoreRequests() {
    if (!requestCursor || moreBusy) return;
    setMoreBusy(true);
    try { const page = await getCategoryRequests(requestCursor); setRequests((current) => [...current, ...page.requests]); setRequestCursor(page.cursor); setError(""); }
    catch { setError("კატეგორიის მოთხოვნები ვერ ჩაიტვირთა. სცადეთ ხელახლა."); }
    finally { setMoreBusy(false); }
  }

  if (loadFailed) return <><PanelHeading title="კატეგორიები" /><LoadError onRetry={() => { void reload().catch(() => setLoadFailed(true)); }} /></>;

  if (loading) {
    return (
      <>
        <PanelHeading title="კატეგორიები" />
        <Skeleton className="h-64" />
      </>
    );
  }

  const pendingRequests = requests.filter((item) => item.status === "pending");

  return (
    <>
      <PanelHeading
        title="კატეგორიები"
        description="სტრუქტურა ორდონიანია და მხოლოდ თქვენ მართავთ. ვენდორი მხოლოდ ქვე-კატეგორიას ირჩევს, ამიტომ კატალოგი მოწესრიგებული რჩება."
      />

      <div className="flex flex-col gap-8">
        {error && <Notice>{error}</Notice>}

        {/* ვენდორების მოთხოვნები */}
        {pendingRequests.length > 0 && (
          <section className="flex flex-col gap-3">
            <SectionHeading title="ვენდორების მოთხოვნები" />
            <ul className="flex flex-col gap-2.5">
              {pendingRequests.map((request) => {
                const parent = roots.find(
                  (item) => item.id === request.parentCategoryId
                );
                return (
                  <Card
                    as="li"
                    key={request.id}
                    className="flex flex-col items-start gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center"
                  >
                    <div className="w-full min-w-0 break-words sm:w-auto sm:flex-1">
                      <p className="font-medium text-gray-900">
                        {request.suggestedName}
                      </p>
                      <p className="text-xs text-gray-500">
                        {request.vendorName}
                        {`, ${
                          (parent?.kind ?? request.kind) === "service"
                            ? "სერვისები"
                            : "პროდუქტები"
                        }`}
                        {parent ? `, სასურველი განყოფილება: ${parent.name}` : ""}
                        {`, ${formatDate(request.createdAt)}`}
                      </p>
                      {request.note && (
                        <p className="mt-1 text-sm text-gray-600">{request.note}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={resolvingId === request.id}
                        onClick={() => resolveRequest(request, "approved")}
                      >
                        <Check size={14} />
                        დამატება
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={resolvingId === request.id}
                        onClick={() => resolveRequest(request, "rejected")}
                      >
                        <X size={14} />
                        უარი
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </ul>
          </section>
        )}

        {/* ახლის დამატება */}
        {requestCursor && <Button variant="outline" onClick={showMoreRequests} disabled={moreBusy}>{moreBusy ? "იტვირთება" : "მეტი მოთხოვნის ჩვენება"}</Button>}

        <section className="flex flex-col gap-3">
          <SectionHeading title="ახალი კატეგორია" />
          <Card className="p-5">
            <form
              onSubmit={handleCreate}
              className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"
            >
              <Field label="სახელი" required>
                <Input
                  type="text"
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="მაგალითად, ხის სათამაშოები"
                />
              </Field>

              <Field label="სად დაემატოს">
                <Select
                  value={newParent}
                  onChange={(event) => setNewParent(event.target.value)}
                >
                  <option value="">მთავარ კატეგორიად</option>
                  {roots.map((root) => (
                    <option key={root.id} value={root.id}>
                      {root.name} ({root.kind === "product" ? "პროდუქტი" : "სერვისი"})
                    </option>
                  ))}
                </Select>
              </Field>

              <Button type="submit" disabled={saving}>
                <Plus size={16} />
                {saving ? "ინახება" : "დამატება"}
              </Button>
            </form>

            {!newParent && (
              <div className="mt-4 max-w-xs">
                <Field label="მთავარი კატეგორიის ტიპი">
                  <Select
                    value={newKind}
                    onChange={(event) =>
                      setNewKind(event.target.value as "product" | "service")
                    }
                  >
                    <option value="product">პროდუქტები</option>
                    <option value="service">სერვისები</option>
                  </Select>
                </Field>
              </div>
            )}
          </Card>
        </section>

        {/* ხე */}
        <section className="flex flex-col gap-3">
          <SectionHeading title="მიმდინარე სტრუქტურა" />
          {tree.length === 0 ? (
            <EmptyState title="კატეგორიები ჯერ არ არის" />
          ) : (
            <div className="flex flex-col gap-6">
              {(["product", "service"] as const).map((kind) => {
                const group = tree.filter((node) => node.category.kind === kind);
                if (group.length === 0) return null;
                return (
                  <div key={kind} className="flex flex-col gap-2">
                    <p className="label-caps text-gray-500">
                      {kind === "product" ? "პროდუქტები" : "სერვისები"}
                    </p>
                    <ul className="flex flex-col gap-2">
                      {group.map((node) => (
                        <CategoryRow
                          key={node.category.id}
                          node={node}
                          open={expanded.has(node.category.id)}
                          onToggle={() => toggle(node.category.id)}
                          editingId={editingId}
                          editingName={editingName}
                          onEditStart={(category) => {
                            setEditingId(category.id);
                            setEditingName(category.name);
                          }}
                          onEditChange={setEditingName}
                          onEditCancel={() => setEditingId(null)}
                          onEditSave={handleRename}
                          onDelete={handleDelete}
                          onCoverChange={handleCover}
                        />
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* კატეგორიის წაშლა პროდუქტების შემოწმების შემდეგ ხდება, ანუ აქ
          მიმდინარე კატალოგი უკვე დაცულია. რაც რჩება და უნდა ითქვას, ის
          არის, რომ მშობელთან ერთად მთელი ტოტი მიდის. */}
      <ConfirmDialog
        open={deleting !== null}
        title="კატეგორიის წაშლა"
        description={
          deleting
            ? deleting.children.length > 0
              ? `„${deleting.node.name}" წაიშლება მისი ${deleting.children.length} ქვე-კატეგორიით. ამ კატეგორიებში პროდუქტი არ არის, ანუ კატალოგს არაფერი აკლდება. აღდგენა შეუძლებელია.`
              : `„${deleting.node.name}" სამუდამოდ ქრება. ამ კატეგორიაში პროდუქტი არ არის, ანუ კატალოგს არაფერი აკლდება.`
            : undefined
        }
        confirmLabel="წაშლა"
        cancelLabel="დახურვა"
        tone="danger"
        busy={deleteBusy}
        error={deleting && error ? error : undefined}
        onConfirm={() =>
          deleting && confirmDelete(deleting.node)
        }
        onCancel={() => {
          setDeleting(null);
          setError("");
        }}
      />
    </>
  );
}

function CategoryRow({
  node,
  open,
  onToggle,
  editingId,
  editingName,
  onEditStart,
  onEditChange,
  onEditCancel,
  onEditSave,
  onDelete,
  onCoverChange,
}: {
  node: CategoryNode;
  open: boolean;
  onToggle: () => void;
  editingId: string | null;
  editingName: string;
  onEditStart: (category: Category) => void;
  onEditChange: (value: string) => void;
  onEditCancel: () => void;
  onEditSave: (category: Category) => void;
  onDelete: (category: Category, children: Category[]) => void;
  onCoverChange: (category: Category, publicId: string) => void;
}) {
  const { category, children } = node;

  function renderActions(target: Category, targetChildren: Category[]) {
    if (editingId === target.id) {
      return (
        <div className="flex items-center gap-1.5">
          <Input
            value={editingName}
            onChange={(event) => onEditChange(event.target.value)}
            className="h-8 w-44 py-1"
            autoFocus
          />
          <Button size="sm" onClick={() => onEditSave(target)}>
            <Check size={14} />
          </Button>
          <Button size="sm" variant="ghost" onClick={onEditCancel}>
            <X size={14} />
          </Button>
        </div>
      );
    }
    return (
      <div className="flex gap-1">
        <button
          onClick={() => onEditStart(target)}
          className="rounded-md p-2 text-gray-500 transition-colors hover:bg-secondary-50 hover:text-secondary-700"
          aria-label={`${target.name} სახელის შეცვლა`}
        >
          <Pencil size={15} />
        </button>
        <button
          onClick={() => onDelete(target, targetChildren)}
          className="rounded-md p-2 text-gray-500 transition-colors hover:bg-primary-50 hover:text-primary-600"
          aria-label={`${target.name} წაშლა`}
        >
          <Trash2 size={15} />
        </button>
      </div>
    );
  }

  return (
    <Card as="li">
      <div className="flex items-center gap-2 p-3">
        <button
          onClick={onToggle}
          className="rounded-md p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
          aria-label={open ? "დახურვა" : "გახსნა"}
          aria-expanded={open}
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>

        <div className="min-w-0 flex-1">
          <p className="font-medium text-gray-900">{category.name}</p>
          <p className="font-mono text-xs text-gray-400">{category.slug}</p>
        </div>

        <Badge tone={children.length > 0 ? "info" : "neutral"}>
          {children.length} ქვე-კატეგორია
        </Badge>

        {renderActions(category, children)}
      </div>

      {open && (
        <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
          <p className="label-caps mb-1 text-gray-500">გარეკანი მთავარ გვერდზე</p>
          {/* რატომ არის ეს აქ.

              ადრე განყოფილების სახეს **ბოლოს ატვირთული პროდუქტის ფოტო**
              იღებდა. ეს ლატარია იყო: სახეს ის ფლობდა, ვინც ბოლოს ატვირთა,
              მთავარი გვერდი ყოველ დღე თავისით იცვლებოდა და ვენდორებს
              შორისაც უსამართლო იყო. ახლა არჩევანი აქ კეთდება.

              ცარიელი ველი შეცდომა არ არის: მაშინ ისევ ბოლო პროდუქტის ფოტო
              ჩადგება, ანუ ახალი განყოფილება ცარიელ ბარათად არ დარჩება. */}
          <p className="mb-3 text-xs leading-relaxed text-gray-500">
            {category.imageUrl
              ? "ეს ფოტო ჩანს მთავარ გვერდზე. წაშლისას ისევ ბოლოს დამატებული პროდუქტის ფოტო ჩადგება."
              : "ფოტო არ არის, ამიტომ ბოლოს დამატებული პროდუქტის ფოტო ჩანს. ატვირთეთ, რომ არჩევანი თქვენი იყოს."}
          </p>
          <ImageUploader
            images={category.imageUrl ? [category.imageUrl] : []}
            max={1}
            onAdd={(publicId) => onCoverChange(category, publicId)}
            onRemove={() => onCoverChange(category, "")}
          />
        </div>
      )}

      {open && (
        <ul className="border-t border-gray-100 bg-gray-50">
          {children.length === 0 ? (
            <li className="px-4 py-3 text-sm text-gray-500">
              ქვე-კატეგორია ჯერ არ არის. დაამატეთ ზემოთა ფორმიდან.
            </li>
          ) : (
            children.map((child) => (
              <li
                key={child.id}
                className="flex items-center gap-3 border-b border-gray-100 px-4 py-2.5 last:border-0"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-gray-800">
                    {child.name}
                  </span>
                  <span className="block font-mono text-xs text-gray-400">
                    {child.slug}
                  </span>
                </span>
                {renderActions(child, [])}
              </li>
            ))
          )}
        </ul>
      )}
    </Card>
  );
}
