<template>
  <n-card class="skill-card" :title="skill.name" size="small" @click="emit('click')">
    <template #header-extra>
      <span @click.stop>
        <n-switch
          :value="skill.enabled"
          :loading="loading"
          @update:value="onToggle"
        />
      </span>
    </template>
    <div class="skill-meta">
      <span class="skill-version">{{ skill._updateCount > 0 ? 'r' + skill._updateCount : 'v' + skill.version }}</span>
      <n-tag v-for="tag in skill.tags" :key="tag" size="tiny" :bordered="false">
        {{ tag }}
      </n-tag>
      <n-tag v-if="usages > 0" size="tiny" type="warning" :bordered="false">
        使用 {{ usages }} 次
      </n-tag>
    </div>
    <p class="skill-desc">{{ skill.description || "暂无描述" }}</p>
  </n-card>
</template>

<script setup>
import { ref } from "vue";
import { useMessage } from "naive-ui";
import { toggleSkill } from "../api/skills";
import { recordUsage } from "../utils/usage";

const props = defineProps({
  skill: { type: Object, required: true },
  usages: { type: Number, default: 0 },
});

const emit = defineEmits(["refresh", "click"]);
const message = useMessage();
const loading = ref(false);

async function onToggle(value) {
  loading.value = true;
  try {
    const res = await toggleSkill(props.skill.name, value);
    if (res.ok) {
      if (value) recordUsage(props.skill.name);
      message.success(`技能 "${props.skill.name}" 已${value ? "启用" : "停用"}`);
      emit("refresh");
    } else if (res.locked) {
      message.warning(`技能 "${props.skill.name}" 被其他程序占用，无法${value ? "启用" : "停用"}`);
    }
  } catch {
    message.error("操作失败");
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.skill-card {
  cursor: pointer;
  transition: box-shadow 0.2s;
}

.skill-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.skill-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.skill-version {
  font-size: 12px;
  color: #888;
  font-family: monospace;
}

.skill-desc {
  font-size: 13px;
  color: #666;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

<style>
[data-theme="dark"] .skill-version {
  color: #9399b2 !important;
}
[data-theme="dark"] .skill-desc {
  color: #a6adc8 !important;
}
</style>