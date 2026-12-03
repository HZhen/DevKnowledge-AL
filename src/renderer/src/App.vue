<script setup lang="ts">
import { useAppStore } from './stores/app'

const store = useAppStore()
</script>

<template>
  <el-container class="shell">
    <el-aside width="220px" class="aside">
      <div class="brand">DevKnowledge AI</div>
      <el-menu :default-active="'/'">
        <el-menu-item index="/">
          <span>首页 / 状态</span>
        </el-menu-item>
      </el-menu>
      <div class="aside-footer">M0 骨架 · 平台：{{ store.platform }}</div>
    </el-aside>
    <el-main class="main">
      <router-view />
    </el-main>
  </el-container>
</template>

<style>
html,
body,
#app {
  height: 100%;
  margin: 0;
}

.shell {
  height: 100%;
}

.aside {
  border-right: 1px solid var(--el-border-color);
  display: flex;
  flex-direction: column;
}

.brand {
  font-weight: 600;
  padding: 16px;
}

.aside-footer {
  margin-top: auto;
  padding: 12px 16px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.main {
  padding: 24px;
}
</style>
