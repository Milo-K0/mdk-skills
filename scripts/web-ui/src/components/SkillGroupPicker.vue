<template>
  <div>
    <n-input
      :value="search"
      @update:value="emit('update:search', $event)"
      placeholder="搜索技能..."
      size="small"
      clearable
      class="search-input"
    />
    <n-space class="batch-actions" :size="6">
      <n-button size="tiny" @click="emit('selectAll')">全选</n-button>
      <n-button size="tiny" @click="emit('invertSelect')">反选</n-button>
      <n-button size="tiny" @click="emit('clearAll')">清空</n-button>
    </n-space>
    <n-checkbox-group :value="modelValue" @update:value="emit('update:modelValue', $event)">
      <div class="modal-skill-groups">
        <div
          v-for="group in groupedSkills"
          :key="group.key"
          class="skill-group"
        >
          <div class="skill-group-header" @click="emit('toggleGroup', group.key)">
            <span class="fold-arrow" :class="{ open: groupOpen[group.key] }">▶</span>
            <span class="skill-group-label">{{
              group.type === "remote" ? group.url : "本地技能"
            }}</span>
            <span class="skill-group-count">{{ filteredGroupSkills(group).length }}</span>
          </div>
          <div v-show="groupOpen[group.key]" class="skill-group-body">
            <n-checkbox
              v-for="skill in filteredGroupSkills(group)"
              :key="skill.name"
              :value="skill.name"
            >
              <span v-html="highlightText(skill.name)" />
            </n-checkbox>
          </div>
        </div>
      </div>
    </n-checkbox-group>
  </div>
</template>

<script setup>
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  search: { type: String, default: "" },
  groupedSkills: { type: Array, default: () => [] },
  groupOpen: { type: Object, default: () => ({}) },
});
const emit = defineEmits(["update:modelValue", "update:search", "toggleGroup", "selectAll", "invertSelect", "clearAll"]);

function filteredGroupSkills(group) {
  if (!props.search) return group.skills;
  const q = props.search.toLowerCase();
  return group.skills.filter((s) => s.name.toLowerCase().includes(q));
}

function highlightText(text) {
  if (!props.search) return text;
  const escaped = props.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(${escaped})`, "gi"), '<mark class="search-highlight">$1</mark>');
}
</script>

<style scoped>
.modal-skill-groups {
  max-height: 50vh;
  overflow-y: auto;
}
.skill-group {
  margin-bottom: 4px;
  border: 1px solid #eee;
  border-radius: 6px;
  overflow: hidden;
}
.skill-group-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  cursor: pointer;
  user-select: none;
  font-size: 13px;
  background: #f8f9fa;
  border-bottom: 1px solid #eee;
  transition: background 0.15s;
}
.skill-group-header:hover {
  background: #eef0f4;
}
.fold-arrow {
  font-size: 10px;
  transition: transform 0.2s;
  color: #999;
  flex-shrink: 0;
}
.fold-arrow.open {
  transform: rotate(90deg);
}
.skill-group-label {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}
.skill-group-count {
  color: #999;
  font-size: 12px;
  flex-shrink: 0;
}
.skill-group-body {
  padding: 8px 10px;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}
.batch-actions {
  margin-bottom: 10px;
}
.search-highlight {
  background: #ffd666;
  padding: 0 2px;
  border-radius: 2px;
}
.search-input {
  margin-bottom: 8px;
}
</style>

<style>
[data-theme="dark"] .skill-group-count {
  color: #6c7086 !important;
}
[data-theme="dark"] .skill-group-header:hover {
  background: rgba(255, 255, 255, 0.04) !important;
}
[data-theme="dark"] .fold-arrow {
  color: #6c7086 !important;
}
[data-theme="dark"] .skill-group-label {
  color: #cdd6f4 !important;
}
[data-theme="dark"] .skill-group {
  border-color: #363b4a !important;
}
[data-theme="dark"] .skill-group-header {
  background: #1e2129 !important;
  border-color: #363b4a !important;
}
[data-theme="dark"] .skill-group-header:hover {
  background: #2a2e3a !important;
}
[data-theme="dark"] .search-highlight {
  background: #8a6d00 !important;
  color: #fff !important;
}
</style>
