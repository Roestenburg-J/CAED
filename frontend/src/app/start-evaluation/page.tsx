"use client";
import React, { useEffect, useState } from "react";
import styles from "./page.module.css";
import { useRouter } from "next/navigation";
import { styled } from "@mui/material/styles";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import DoneIcon from "@mui/icons-material/Done";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  LinearProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import LoadingButton from "@mui/lab/LoadingButton";

import { getDetections } from "@/services/Retreive/Retreive";
import { uploadCleanDataset } from "@/services/Utils/Utils";
import {
  evaluateAttributeErrors,
  evaluateCombinedResults,
  evaluateDepViolations,
} from "@/services/Evaluate/Evaluate";
import theme from "@/theme/theme";

const VisuallyHiddenInput = styled("input")({
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  height: 1,
  overflow: "hidden",
  position: "absolute",
  bottom: 0,
  left: 0,
  whiteSpace: "nowrap",
  width: 1,
});

interface Detection {
  dataset_id: string;
  dataset_name: string;
  created_at: string;
  type: string;
  model: string;
  used_attribute: boolean;
  used_dependency: boolean;
  used_dependency_violations: boolean;
}

type EvalState = {
  attribute: boolean;
  depViol: boolean;
  combined: boolean;
};

export default function StartEvaluation() {
  const router = useRouter();
  const [detections, setDetections] = useState<Detection[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Detection | null>(null);
  const [cleanFile, setCleanFile] = useState<File | null>(null);
  const [cleanFileReady, setCleanFileReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [evalLoading, setEvalLoading] = useState<EvalState>({
    attribute: false,
    depViol: false,
    combined: false,
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetch = async () => {
      setLoading(true);
      try {
        const data: Detection[] = await getDetections();
        setDetections(data.filter((d) => d.type === "detection"));
      } catch {
        setError("Failed to load detections.");
      } finally {
        setLoading(false);
      }
    };
    fetch();
  }, []);

  const handleRowClick = (detection: Detection) => {
    setSelected(detection);
    setCleanFile(null);
    setCleanFileReady(false);
    setError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCleanFile(file);
    setCleanFileReady(true);
  };

  const handleSubmit = async () => {
    if (!selected || !cleanFile) return;
    setSubmitting(true);
    setError(null);

    try {
      await uploadCleanDataset({ dataset_id: selected.dataset_id, clean_file: cleanFile });

      const { used_attribute, used_dependency_violations } = selected;
      const newEvalLoading: EvalState = {
        attribute: used_attribute,
        depViol: used_dependency_violations,
        combined: used_attribute && used_dependency_violations,
      };
      setEvalLoading(newEvalLoading);

      const attributePromise = used_attribute
        ? evaluateAttributeErrors(selected.dataset_id).finally(() =>
            setEvalLoading((prev) => ({ ...prev, attribute: false }))
          )
        : Promise.resolve();

      const depViolPromise = used_dependency_violations
        ? evaluateDepViolations(selected.dataset_id).finally(() =>
            setEvalLoading((prev) => ({ ...prev, depViol: false }))
          )
        : Promise.resolve();

      await Promise.all([attributePromise, depViolPromise]);

      if (used_attribute && used_dependency_violations) {
        await evaluateCombinedResults(selected.dataset_id).finally(() =>
          setEvalLoading((prev) => ({ ...prev, combined: false }))
        );
      }

      router.push(
        `/evaluate?dataset_id=${selected.dataset_id}&attribute=${used_attribute}&dep=${selected.used_dependency}&depViol=${used_dependency_violations}`
      );
    } catch (err: any) {
      setError(err?.message ?? "An error occurred during evaluation.");
      setSubmitting(false);
      setEvalLoading({ attribute: false, depViol: false, combined: false });
    }
  };

  const anyEvalRunning =
    evalLoading.attribute || evalLoading.depViol || evalLoading.combined;

  return (
    <div className={styles.page}>
      <Typography variant="h4">Evaluate a Detection</Typography>

      <Alert severity="info" sx={{ width: "100%", maxWidth: 900 }}>
        First run a detection on your dataset, then select it below and upload
        the clean ground-truth version to evaluate the results.
      </Alert>

      {error && (
        <Alert severity="error" sx={{ width: "100%", maxWidth: 900 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <CircularProgress />
      ) : detections.length === 0 ? (
        <Box textAlign="center">
          <Typography color="textSecondary" gutterBottom>
            No unevaluated detections found.
          </Typography>
          <Button variant="outlined" onClick={() => router.push("/detect")}>
            Run a Detection
          </Button>
        </Box>
      ) : (
        <TableContainer
          component={Paper}
          sx={{ maxHeight: 300, width: "100%", maxWidth: 900 }}
        >
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {["Dataset Name", "Date", "Model", "Analyses"].map((h) => (
                  <TableCell
                    key={h}
                    className={styles.stickyHeader}
                    sx={{
                      background: theme.palette.primary.main,
                      color: theme.palette.primary.contrastText,
                    }}
                  >
                    {h}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {detections.map((d) => (
                <TableRow
                  key={d.dataset_id}
                  hover
                  selected={selected?.dataset_id === d.dataset_id}
                  onClick={() => handleRowClick(d)}
                  sx={{ cursor: "pointer" }}
                >
                  <TableCell>{d.dataset_name}</TableCell>
                  <TableCell>
                    {new Date(d.created_at).toLocaleString()}
                  </TableCell>
                  <TableCell>{d.model}</TableCell>
                  <TableCell>
                    <Box className={styles.analysisChips}>
                      {d.used_attribute && (
                        <Chip label="Attribute" size="small" />
                      )}
                      {d.used_dependency && (
                        <Chip label="Dependency" size="small" />
                      )}
                      {d.used_dependency_violations && (
                        <Chip label="Violations" size="small" />
                      )}
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {selected && (
        <Box
          sx={{
            width: "100%",
            maxWidth: 900,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <Typography variant="subtitle1">
            Selected: <strong>{selected.dataset_name}</strong>
          </Typography>

          <Box className={styles.uploadRow}>
            <LoadingButton
              variant="outlined"
              component="label"
              disabled={submitting}
            >
              {cleanFileReady ? <DoneIcon sx={{ mr: 1 }} /> : <UploadFileIcon sx={{ mr: 1 }} />}
              {cleanFileReady ? cleanFile?.name : "Upload Clean Dataset"}
              <VisuallyHiddenInput type="file" onChange={handleFileChange} />
            </LoadingButton>

            <Button
              variant="contained"
              disabled={!cleanFileReady || submitting}
              onClick={handleSubmit}
            >
              {submitting ? "Evaluating…" : "Start Evaluation"}
            </Button>
          </Box>

          {anyEvalRunning && (
            <Box sx={{ width: "100%" }}>
              {evalLoading.attribute && (
                <Box mb={1}>
                  <Typography variant="caption">Evaluating attribute errors…</Typography>
                  <LinearProgress />
                </Box>
              )}
              {evalLoading.depViol && (
                <Box mb={1}>
                  <Typography variant="caption">Evaluating dependency violations…</Typography>
                  <LinearProgress />
                </Box>
              )}
              {evalLoading.combined && (
                <Box mb={1}>
                  <Typography variant="caption">Computing combined results…</Typography>
                  <LinearProgress />
                </Box>
              )}
            </Box>
          )}
        </Box>
      )}
    </div>
  );
}
