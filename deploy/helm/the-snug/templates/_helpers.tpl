{{/* Labels every object carries. */}}
{{- define "snug.labels" -}}
{{ include "snug.selector" . }}
app.kubernetes.io/version: {{ .Values.image.tag | default .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ .Chart.Name }}-{{ .Chart.Version }}
{{- end }}

{{/* The labels a Service or policy finds the pods by. They can never change on a Deployment that exists. */}}
{{- define "snug.selector" -}}
app.kubernetes.io/name: the-snug
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "snug.image" -}}
{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}
{{- end }}

{{- define "snug.claim" -}}
{{ .Values.storage.existingClaim | default (printf "%s-data" .Release.Name) }}
{{- end }}

{{/* No root, no extra rights, a read-only disk: what Kubernetes calls the "restricted" standard. */}}
{{- define "snug.podSecurity" -}}
runAsNonRoot: true
runAsUser: 10001
runAsGroup: 10001
fsGroup: 10001
seccompProfile: {type: RuntimeDefault}
{{- end }}
{{- define "snug.containerSecurity" -}}
allowPrivilegeEscalation: false
readOnlyRootFilesystem: true
capabilities: {drop: [ALL]}
{{- end }}
