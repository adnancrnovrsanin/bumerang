"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "convex/react";
import { Box, Picture } from "@gravity-ui/icons";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  Description,
  FieldError,
  Fieldset,
  Form,
  Input,
  InputGroup,
  Label,
  ListBox,
  Select,
  Skeleton,
  Spinner,
  TextArea,
  TextField,
  toast,
} from "@heroui/react";
import { buttonVariants, labelVariants } from "@heroui/styles";
import { DropZone, EmptyState } from "@heroui-pro/react";
import { api } from "@bumerang/backend/convex/_generated/api";
import type { Id } from "@bumerang/backend/convex/_generated/dataModel";
import {
  EQUIPMENT_TYPES,
  EQUIPMENT_TYPE_LABELS,
  type EquipmentType,
} from "@bumerang/backend/convex/lib/equipmentMeta";
import {
  OFFLINE_ERROR_MESSAGE,
  extractAppError,
} from "@bumerang/backend/convex/lib/errors";
import { formatDinars } from "@bumerang/backend/convex/lib/pricing";
import {
  EQUIPMENT_DESCRIPTION_MAX,
  EQUIPMENT_NAME_MAX,
  EQUIPMENT_PHOTO_MIME_TYPES,
  equipmentPhotoFileError,
  parseIntegerInput,
} from "@bumerang/backend/convex/lib/validation";
import { EquipmentPhoto } from "@/components/kinds/equipment-kinds";
import {
  OfflineMutationError,
  isOfflineError,
  useGuardedMutation,
} from "@/lib/connection-gate";
import { useBelgradeTodayStartMs } from "@/lib/today";
import {
  type EquipmentFormMode,
  type EquipmentFormValues,
  createEquipmentFormSchema,
} from "@/lib/validation/equipment";

export type EquipmentBreadcrumbItem = {
  label: string;
  href?: string;
};

export type EquipmentFormProps =
  | { mode: "create" }
  | { mode: "edit"; equipmentId: string };

type EditableEquipment = {
  _id: Id<"equipment">;
  name: string;
  type: EquipmentType;
  description: string;
  pricePerHour: number;
  inspectionPeriodDays: number;
  photoUrl: string | null;
};

const PHOTO_ACCEPT = EQUIPMENT_PHOTO_MIME_TYPES.join(",");

const EMPTY_FORM_VALUES: EquipmentFormValues = {
  name: "",
  type: "",
  description: "",
  pricePerHour: "",
  inspectionPeriodDays: "",
  photo: null,
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
}

function getFormatColor(ext: string): "blue" | "green" | "gray" {
  switch (ext) {
    case "PNG":
      return "green";
    case "JPG":
    case "JPEG":
      return "blue";
    default:
      return "gray";
  }
}

export function EquipmentBreadcrumbs({
  items,
}: {
  items: readonly EquipmentBreadcrumbItem[];
}) {
  return (
    <Breadcrumbs>
      {items.map((item) => (
        <Breadcrumbs.Item
          key={item.label}
          href={item.href}
          className={item.href ? "no-underline" : undefined}
        >
          {item.label}
        </Breadcrumbs.Item>
      ))}
    </Breadcrumbs>
  );
}

export function EquipmentFormSkeleton() {
  return (
    <Card className="p-6">
      <Card.Content className="flex flex-col gap-6">
        <Skeleton className="h-14 w-full rounded-xl" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-36 rounded" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-5 w-52 rounded" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
        <div className="flex gap-3">
          <Skeleton className="h-10 w-40 rounded-xl" />
          <Skeleton className="h-10 w-24 rounded-xl" />
        </div>
      </Card.Content>
    </Card>
  );
}

function useObjectUrl(file: File | null): string | null {
  const [state, setState] = useState<{ file: File; url: string } | null>(null);

  useEffect(() => {
    if (file === null) {
      return;
    }
    const url = URL.createObjectURL(file);
    const frameId = requestAnimationFrame(() => {
      setState({ file, url });
    });
    return () => {
      cancelAnimationFrame(frameId);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  return file !== null && state?.file === file ? state.url : null;
}

function EquipmentFormBody({
  mode,
  existing,
}: {
  mode: EquipmentFormMode;
  existing?: EditableEquipment;
}) {
  const router = useRouter();
  const generateUploadUrl = useGuardedMutation(
    api.files.generateEquipmentUploadUrl,
  );
  const createEquipment = useGuardedMutation(api.equipment.create);
  const updateEquipment = useGuardedMutation(api.equipment.update);

  const [formError, setFormError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const savedSuccessfullyRef = useRef(false);

  const photoInputId = useId();
  const photoLabelId = useId();
  const photoHintId = useId();
  const photoErrorId = useId();

  const schema = useMemo(() => createEquipmentFormSchema(mode), [mode]);

  const initialValues: EquipmentFormValues = useMemo(
    () =>
      existing
        ? {
            name: existing.name,
            type: existing.type,
            description: existing.description,
            pricePerHour: String(existing.pricePerHour),
            inspectionPeriodDays: String(existing.inspectionPeriodDays),
            photo: null,
          }
        : EMPTY_FORM_VALUES,
    [existing],
  );

  const form = useForm<EquipmentFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initialValues,
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: true,
  });

  const selectedPhoto = useWatch({
    control: form.control,
    name: "photo",
  });
  const validSelectedPhoto =
    selectedPhoto && equipmentPhotoFileError(selectedPhoto) === null
      ? selectedPhoto
      : null;
  const previewUrl = useObjectUrl(validSelectedPhoto);

  useEffect(() => {
    if (failedAttempts > 0) {
      alertRef.current?.focus();
    }
  }, [failedAttempts]);

  const isDirty = form.formState.isDirty;

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!savedSuccessfullyRef.current && isDirty) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const showFormAlert = useCallback((message: string) => {
    setFormError(message);
    setFailedAttempts((count) => count + 1);
  }, []);

  async function uploadEquipmentPhoto(file: File): Promise<Id<"_storage">> {
    const uploadUrl = await generateUploadUrl({});
    let uploadResponse: Response;
    try {
      uploadResponse = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
    } catch {
      throw new OfflineMutationError();
    }

    if (!uploadResponse.ok) {
      throw new Error("Otpremanje fotografije nije uspelo.");
    }

    const payload = (await uploadResponse.json()) as {
      storageId?: Id<"_storage">;
    };
    if (!payload.storageId) {
      throw new Error("Nedostaje identifikator otpremljene fotografije.");
    }
    return payload.storageId;
  }

  async function onSubmit(values: EquipmentFormValues) {
    if (submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setFormError(null);

    const trimmedName = values.name.trim();
    const trimmedDescription = values.description.trim();
    const pricePerHour = parseIntegerInput(values.pricePerHour);
    const inspectionPeriodDays = parseIntegerInput(values.inspectionPeriodDays);

    try {
      let photoId: Id<"_storage"> | undefined;
      if (values.photo !== null) {
        photoId = await uploadEquipmentPhoto(values.photo);
      }

      if (mode === "create") {
        if (photoId === undefined) {
          form.setError(
            "photo",
            { type: "manual", message: "Dodaj fotografiju opreme." },
            { shouldFocus: true },
          );
          return;
        }
        const result = await createEquipment({
          name: trimmedName,
          type: values.type,
          description: trimmedDescription,
          pricePerHour,
          inspectionPeriodDays,
          photoId,
        });

        if (result.status === "error") {
          result.errors.forEach((err, index) => {
            form.setError(
              err.field,
              { type: "server", message: err.message },
              { shouldFocus: index === 0 },
            );
          });
          return;
        }

        savedSuccessfullyRef.current = true;
        form.reset({
          name: trimmedName,
          type: values.type,
          description: trimmedDescription,
          pricePerHour: String(pricePerHour),
          inspectionPeriodDays: String(inspectionPeriodDays),
          photo: null,
        });
        toast.success("Oprema je dodata.", { timeout: 5000 });
        router.replace(`/oprema/${result.equipmentId}?kreirano=1`);
        return;
      }

      if (!existing) {
        showFormAlert("Oprema nije pronađena.");
        return;
      }

      const result = await updateEquipment({
        equipmentId: existing._id,
        name: trimmedName,
        type: values.type,
        description: trimmedDescription,
        pricePerHour,
        inspectionPeriodDays,
        ...(photoId !== undefined ? { photoId } : {}),
      });

      if (result.status === "error") {
        result.errors.forEach((err, index) => {
          form.setError(
            err.field,
            { type: "server", message: err.message },
            { shouldFocus: index === 0 },
          );
        });
        return;
      }

      savedSuccessfullyRef.current = true;
      form.reset({
        name: trimmedName,
        type: values.type,
        description: trimmedDescription,
        pricePerHour: String(pricePerHour),
        inspectionPeriodDays: String(inspectionPeriodDays),
        photo: null,
      });
      toast.success("Izmene opreme su sačuvane.", { timeout: 5000 });
      router.push(`/oprema/${existing._id}`);
    } catch (error) {
      if (isOfflineError(error)) {
        showFormAlert(OFFLINE_ERROR_MESSAGE);
        return;
      }
      const appErr = extractAppError(error);
      if (appErr !== null) {
        showFormAlert(appErr.message);
        return;
      }
      showFormAlert("Čuvanje opreme nije uspelo. Pokušaj ponovo.");
    } finally {
      submittingRef.current = false;
    }
  }

  const isPending = form.formState.isSubmitting;
  const cancelHref = mode === "edit" && existing ? `/oprema/${existing._id}` : "/";

  return (
    <Card className="p-6">
      <Card.Content className="flex flex-col gap-6">
        {mode === "create" ? (
          <Alert status="accent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Podrazumevana podešavanja</Alert.Title>
              <Alert.Description>
                Nova oprema dobija status Dostupna, generisan QR kod i prvi rok
                redovne kontrole računat od danas.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : existing ? (
          <Alert status="accent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>Napomena o izmenama</Alert.Title>
              <Alert.Description>
                Nova cena važi samo za nove rezervacije, postojeće zadržavaju{" "}
                {formatDinars(existing.pricePerHour)}. Novi period kontrole
                računa se od poslednje kontrole. Status se menja posebnom akcijom.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        <Form
          className="flex flex-col gap-6"
          validationBehavior="aria"
          onSubmit={(event) => {
            void form.handleSubmit(onSubmit)(event);
          }}
        >
          {formError !== null ? (
            <div
              ref={alertRef}
              tabIndex={-1}
              role="alert"
              className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Alert status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{formError}</Alert.Title>
                </Alert.Content>
              </Alert>
            </div>
          ) : null}

          <Fieldset className="w-full">
            <Fieldset.Legend>Osnovni podaci</Fieldset.Legend>
            <Fieldset.Group>
              <Controller
                name="name"
                control={form.control}
                render={({ field, fieldState }) => (
                  // inspect-ignore missing-autocomplete: Equipment item title (not a person's name); autoComplete="off" is set on the inner Input.
                  <TextField
                    fullWidth
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Naziv opreme</Label>
                    {/* inspect-ignore autocomplete-off-personal: Equipment item title (not a person's name); autoComplete="off" is specified in the Craft forms plan. */}
                    <Input
                      ref={field.ref}
                      variant="secondary"
                      autoComplete="off"
                      placeholder="npr. Kamera Sony ZV-E10"
                    />
                    <Description>
                      Do {EQUIPMENT_NAME_MAX} znakova, npr. Kamera Sony ZV-E10.
                    </Description>
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </TextField>
                )}
              />

              <Controller
                name="type"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Select
                    fullWidth
                    name={field.name}
                    value={field.value || null}
                    onChange={(key) =>
                      field.onChange(typeof key === "string" ? key : "")
                    }
                    onBlur={field.onBlur}
                    placeholder="Izaberi tip opreme"
                    variant="secondary"
                    isRequired
                    isInvalid={fieldState.invalid}
                    validationBehavior="aria"
                  >
                    <Label>Tip opreme</Label>
                    <Select.Trigger ref={field.ref}>
                      <Select.Value />
                      <Select.Indicator />
                    </Select.Trigger>
                    <Select.Popover>
                      <ListBox aria-label="Tipovi opreme">
                        {EQUIPMENT_TYPES.map((type) => (
                          <ListBox.Item
                            key={type}
                            id={type}
                            textValue={EQUIPMENT_TYPE_LABELS[type]}
                          >
                            {EQUIPMENT_TYPE_LABELS[type]}
                            <ListBox.ItemIndicator />
                          </ListBox.Item>
                        ))}
                      </ListBox>
                    </Select.Popover>
                    <FieldError>{fieldState.error?.message}</FieldError>
                  </Select>
                )}
              />

              <Controller
                name="description"
                control={form.control}
                render={({ field, fieldState }) => {
                  const charCount = [...field.value].length;
                  return (
                    <TextField
                      fullWidth
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      isRequired
                      isInvalid={fieldState.invalid}
                      validationBehavior="aria"
                    >
                      <Label>Opis</Label>
                      <TextArea
                        ref={field.ref}
                        variant="secondary"
                        rows={4}
                        placeholder="Kratak opis opreme, dodatne opreme u kompletu i napomene za korišćenje"
                      />
                      <Description className="tabular-nums">
                        {charCount} / {EQUIPMENT_DESCRIPTION_MAX}
                      </Description>
                      <FieldError>{fieldState.error?.message}</FieldError>
                    </TextField>
                  );
                }}
              />
            </Fieldset.Group>
          </Fieldset>

          <Fieldset className="w-full">
            <Fieldset.Legend>Cena, kontrola i fotografija</Fieldset.Legend>
            <Fieldset.Group>
              <div className="grid gap-4 sm:grid-cols-2">
                <Controller
                  name="pricePerHour"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <TextField
                      fullWidth
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      autoComplete="off"
                      isRequired
                      isInvalid={fieldState.invalid}
                      validationBehavior="aria"
                    >
                      <Label>Cena po satu</Label>
                      <InputGroup fullWidth variant="secondary">
                        <InputGroup.Input
                          ref={field.ref}
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="500"
                        />
                        <InputGroup.Suffix>din/h</InputGroup.Suffix>
                      </InputGroup>
                      <Description>Ceo broj veći od 0.</Description>
                      <FieldError>{fieldState.error?.message}</FieldError>
                    </TextField>
                  )}
                />

                <Controller
                  name="inspectionPeriodDays"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <TextField
                      fullWidth
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      onBlur={field.onBlur}
                      autoComplete="off"
                      isRequired
                      isInvalid={fieldState.invalid}
                      validationBehavior="aria"
                    >
                      <Label>Period redovne kontrole</Label>
                      <InputGroup fullWidth variant="secondary">
                        <InputGroup.Input
                          ref={field.ref}
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="30"
                        />
                        <InputGroup.Suffix>dana</InputGroup.Suffix>
                      </InputGroup>
                      <Description>Ceo broj od 7 do 365 dana.</Description>
                      <FieldError>{fieldState.error?.message}</FieldError>
                    </TextField>
                  )}
                />
              </div>

              <Controller
                name="photo"
                control={form.control}
                render={({ field, fieldState }) => {
                  const errorMessage = fieldState.error?.message;
                  const describedBy = errorMessage
                    ? `${photoHintId} ${photoErrorId}`
                    : photoHintId;

                  const handlePhotoSelect = (file: File) => {
                    field.onChange(file);
                    void form.trigger("photo");
                  };

                  const handleRemovePhoto = () => {
                    field.onChange(null);
                    if (form.formState.isSubmitted || mode === "edit") {
                      void form.trigger("photo");
                    } else {
                      form.clearErrors("photo");
                    }
                  };

                  const selectedExt = field.value
                    ? getFileExtension(field.value.name)
                    : "";

                  return (
                    <div className="flex flex-col gap-2">
                      <Label
                        id={photoLabelId}
                        htmlFor={photoInputId}
                        isRequired={mode === "create"}
                        isInvalid={fieldState.invalid}
                        className={labelVariants({
                          isRequired: mode === "create",
                          isInvalid: fieldState.invalid,
                        })}
                      >
                        Fotografija opreme
                      </Label>

                      {mode === "edit" && existing ? (
                        <div className="flex items-center gap-4 rounded-2xl border border-border/70 bg-surface-secondary/50 p-3">
                          <EquipmentPhoto
                            photoUrl={previewUrl ?? existing.photoUrl}
                            alt={
                              previewUrl
                                ? "Pregled nove fotografije opreme"
                                : existing.name
                            }
                            size="lg"
                          />
                          <div className="flex flex-col gap-1">
                            <span className="text-sm font-medium text-foreground">
                              {previewUrl
                                ? "Nova fotografija spremna za čuvanje"
                                : "Trenutna fotografija"}
                            </span>
                            <span className="text-xs text-muted">
                              {previewUrl
                                ? "Ukloni izabrani fajl ispod ako želiš da zadržiš postojeću."
                                : "Dodaj novi fajl ispod samo ako želiš da zameniš fotografiju."}
                            </span>
                          </div>
                        </div>
                      ) : previewUrl ? (
                        <div className="flex items-center gap-4 rounded-2xl border border-border/70 bg-surface-secondary/50 p-3">
                          <EquipmentPhoto
                            photoUrl={previewUrl}
                            alt="Pregled izabrane fotografije opreme"
                            size="lg"
                          />
                          <div className="flex flex-col gap-1">
                            <span className="text-sm font-medium text-foreground">
                              Pregled fotografije
                            </span>
                            <span className="text-xs text-muted">
                              Izabrana fotografija biće otpremljena prilikom čuvanja.
                            </span>
                          </div>
                        </div>
                      ) : null}

                      <DropZone className="w-full">
                        <DropZone.Area
                          aria-labelledby={photoLabelId}
                          aria-describedby={describedBy}
                          onDrop={async (event) => {
                            for (const item of event.items) {
                              if (item.kind === "file") {
                                const droppedFile = await item.getFile();
                                handlePhotoSelect(droppedFile);
                                break;
                              }
                            }
                          }}
                        >
                          <DropZone.Icon>
                            <Picture className="size-5" aria-hidden="true" />
                          </DropZone.Icon>
                          <DropZone.Label>
                            {mode === "edit"
                              ? "Zameni fotografiju"
                              : "Prevuci fotografiju ovde ili izaberi fajl"}
                          </DropZone.Label>
                          <DropZone.Description id={photoHintId}>
                            JPG ili PNG, najviše 5 MB.
                          </DropZone.Description>
                          <DropZone.Trigger
                            ref={field.ref}
                            aria-describedby={describedBy}
                            aria-invalid={fieldState.invalid || undefined}
                          >
                            Izaberi fotografiju
                          </DropZone.Trigger>
                        </DropZone.Area>

                        <DropZone.Input
                          id={photoInputId}
                          accept={PHOTO_ACCEPT}
                          onSelect={(fileList) => {
                            const picked = fileList.item(0);
                            if (picked) {
                              handlePhotoSelect(picked);
                            }
                          }}
                        />

                        {field.value !== null ? (
                          <DropZone.FileList>
                            <DropZone.FileItem
                              status={
                                isPending
                                  ? "uploading"
                                  : fieldState.invalid
                                    ? "failed"
                                    : "complete"
                              }
                            >
                              <DropZone.FileFormatIcon
                                color={getFormatColor(selectedExt)}
                                format={selectedExt || "IMG"}
                              />
                              <DropZone.FileInfo>
                                <DropZone.FileName>
                                  {field.value.name}
                                </DropZone.FileName>
                                <DropZone.FileMeta>
                                  {formatFileSize(field.value.size)}
                                </DropZone.FileMeta>
                              </DropZone.FileInfo>
                              <DropZone.FileRemoveTrigger
                                aria-label={`Ukloni fotografiju ${field.value.name}`}
                                onPress={handleRemovePhoto}
                              />
                            </DropZone.FileItem>
                          </DropZone.FileList>
                        ) : null}
                      </DropZone>

                      {errorMessage ? (
                        <p
                          id={photoErrorId}
                          role="alert"
                          className="text-xs font-medium text-danger"
                        >
                          {errorMessage}
                        </p>
                      ) : null}
                    </div>
                  );
                }}
              />
            </Fieldset.Group>

            <Fieldset.Actions className="pt-2">
              <Button type="submit" isPending={isPending}>
                {({ isPending: pending }) => (
                  <>
                    {pending ? <Spinner color="current" size="sm" /> : null}
                    {mode === "create"
                      ? "Sačuvaj i generiši QR"
                      : "Sačuvaj izmene"}
                  </>
                )}
              </Button>
              <NextLink
                href={cancelHref}
                className={buttonVariants({ variant: "outline" })}
              >
                Odustani
              </NextLink>
            </Fieldset.Actions>
          </Fieldset>
        </Form>
      </Card.Content>
    </Card>
  );
}

function EditEquipmentForm({ equipmentId }: { equipmentId: string }) {
  const todayStartMs = useBelgradeTodayStartMs();
  const detail = useQuery(api.equipment.getDetail, {
    equipmentId,
    todayStartMs,
  });

  if (detail === undefined) {
    return (
      <section className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <EquipmentBreadcrumbs
            items={[
              { label: "Pregled opreme", href: "/" },
              { label: "Izmena opreme" },
            ]}
          />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Izmena opreme
          </h1>
        </header>
        <EquipmentFormSkeleton />
      </section>
    );
  }

  if (detail === null) {
    return (
      <section className="flex flex-col gap-6">
        <header className="flex flex-col gap-2">
          <EquipmentBreadcrumbs
            items={[
              { label: "Pregled opreme", href: "/" },
              { label: "Oprema nije pronađena" },
            ]}
          />
          <h1 className="sr-only">Oprema nije pronađena</h1>
        </header>
        <Card className="p-6">
          <EmptyState>
            <EmptyState.Header>
              <EmptyState.Media variant="icon">
                <Box aria-hidden="true" />
              </EmptyState.Media>
              <EmptyState.Title>Oprema nije pronađena</EmptyState.Title>
              <EmptyState.Description>
                Tražena jedinica opreme ne postoji ili je uklonjena iz kataloga.
              </EmptyState.Description>
            </EmptyState.Header>
            <EmptyState.Content>
              <NextLink href="/" className={buttonVariants({ variant: "outline" })}>
                Nazad na pregled opreme
              </NextLink>
            </EmptyState.Content>
          </EmptyState>
        </Card>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <EquipmentBreadcrumbs
          items={[
            { label: "Pregled opreme", href: "/" },
            {
              label: detail.equipment.name,
              href: `/oprema/${detail.equipment._id}`,
            },
            { label: "Izmena" },
          ]}
        />
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Izmena opreme
          </h1>
          <p className="text-sm text-muted">{detail.equipment.name}</p>
        </div>
      </header>
      <EquipmentFormBody mode="edit" existing={detail.equipment} />
    </section>
  );
}

export function EquipmentForm(props: EquipmentFormProps) {
  if (props.mode === "create") {
    return <EquipmentFormBody mode="create" />;
  }
  return <EditEquipmentForm equipmentId={props.equipmentId} />;
}
