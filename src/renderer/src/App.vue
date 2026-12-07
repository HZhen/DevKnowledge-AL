<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useLibraryStore } from './stores/library'
import { useSettingsStore } from './stores/settings'

const route = useRoute()
const library = useLibraryStore()
const settings = useSettingsStore()
const platform = window.api.platform

onMounted(() => {
  void settings.init()
})
</script>

<template>
  <el-container class="shell">
    <el-aside width="220px" class="aside">
      <div class="brand">DevKnowledge AI</div>
      <el-menu router :default-active="route.path">
        <el-menu-item index="/">
          <span>知识库</span>
        </el-menu-item>
        <el-menu-item index="/documents">
          <span>文档</span>
        </el-menu-item>
        <el-menu-item index="/trash"><span>回收站</span></el-menu-item>
        <el-menu-item index="/tasks">
          <span>任务</span>
        </el-menu-item>
        <el-menu-item index="/search">
          <span>搜索</span>
        </el-menu-item>
        <el-menu-item index="/chat">
          <span>问答</span>
        </el-menu-item>
        <el-menu-item index="/settings">
          <span>设置</span>
        </el-menu-item>
      </el-menu>
      <div class="aside-footer">
        M1 · {{ library.isOpen ? '已打开知识库' : '未打开知识库' }} · {{ platform }}
      </div>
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
