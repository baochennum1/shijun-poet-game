# 资料来源与许可范围

识君的原创程序、界面、项目文档和自行编写的线索采用 [MIT 许可证](LICENSE)。下列资料保留各自的来源和许可说明。项目的许可范围不延伸至外部数据库、现代译注、赏析或所链接网站的其他内容。

## 人物线索与图片

- 人物资料参考古籍、博物馆藏品说明、古诗文网和百度百科等。每位人物的参考链接保存在题库的 `sources` 中，揭晓答案后可以查看。难度、属性标签和传世作品数量分档属于游戏设计，欢迎附出处纠错。
- `assets/` 下的水墨远山和青绿山水是为本项目生成的 AI 背景图。项目作者允许按 MIT 许可条件随项目使用和修改这些背景图。`docs/gameplay.jpg` 为游戏实机截图。

## 双人诗词题库

题库只收录古代作品的选句、作者和篇名。整理过程中参考了以下古籍数字化项目，进行了简繁转换、出处匹配、筛选、去重与分档。分档是游戏设计中的估计。

- [中华古诗词数据库](https://github.com/chinese-poetry/chinese-poetry/tree/b8594f81a89752241442f2ce267d6f66f96704ee) 中的唐诗、宋词、元曲等古籍文本
- [中华古诗文数据库](https://github.com/aopao/chinese-gushiwen/tree/c2345d0abf2404b8b3601e4afc2e8fd12f90d6c8) 中的古代原文与名句索引

中华古诗文数据库在所参考的版本中没有列出独立的开源许可证。识君使用古代作品选句和作者、篇名等出处信息，未打包该项目的数据库、现代译文、赏析或音频。

## 软件依赖

服务器通过 npm 安装 [ws](https://github.com/websockets/ws)，其 [MIT 许可和版权声明](https://github.com/websockets/ws/blob/master/LICENSE) 随依赖包提供。

## chinese-poetry 原许可声明

The MIT License (MIT)

Copyright (c) 2016 JackeyGao

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
