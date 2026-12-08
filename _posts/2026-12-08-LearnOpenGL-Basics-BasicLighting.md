---
title: Basic Lighting
description: 介绍 Phong 与 Blinn-Phong 光照模型，包括环境光、漫反射和镜面反射，并在 GLSL 中实现逐片段光照。
date: 2026-12-08 00:00:00 +0800
categories: [Computer Graphics, LearnOpenGL, Basics]
tags: [computergraphics, learnopengl, lighting, phong, blinn-phong]     # TAG names should always be lowercase
math: true
---

## Introduction

现实世界中的光照非常复杂，受到光源类型、物体表面材质、遮挡关系以及光线多次反弹等众多因素影响。要在有限的计算资源下完整模拟这些过程并不现实，因此实时渲染通常使用对现实的近似：这些简化模型计算量较小，同时视觉上仍然与真实光照较为接近。Phong 光照模型就是其中一种经典模型。

Phong 光照模型由三个分量组成：

* **环境光（Ambient）**：即使场景中没有直接光源，物体通常也不会完全变黑。环境光用一个较小的常量近似环境中散射和反弹的光，使物体始终保留一定亮度。
* **漫反射（Diffuse）**：描述光源方向对表面亮度的影响。表面越正对光源，接收到的光越多，看起来越亮；这是光照模型中最主要的视觉分量。
* **镜面反射（Specular）**：近似光滑表面上的高光。与漫反射不同，高光还取决于观察方向，并且其颜色更接近光源颜色，而不是物体本身的颜色。

下面展示了这三个分量单独作用以及组合后的效果：

![Phong 光照模型的三个分量](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Phong.png)
_环境光、漫反射、镜面反射及其组合效果_

Phong 模型简单高效，但镜面反射项在低光泽度下会出现明显的高光截断。Blinn-Phong 模型在 Phong 的基础上改进了镜面反射的计算方式，使用半程向量代替反射向量，从而避免这一问题。本文将先介绍 Phong 模型，再介绍 Blinn-Phong 模型，并比较两者的差异。

## Phong

Phong 模型将光照拆分为环境光、漫反射和镜面反射三个分量，分别计算后再相加。下面依次介绍这三个分量，然后给出完整的着色器实现。

### Ambient Lighting

现实中的光通常不只来自一个光源，而是来自周围环境中大量可见或不可见的光源。光线还会在物体之间散射和反弹，照亮那些并没有被光源直接照射到的区域。考虑这些间接光照的算法称为全局光照（global illumination），但它们的计算通常非常昂贵。

为了以较低成本近似这种效果，可以给物体添加一个恒定的环境光分量。环境光不依赖表面法线、光源方向或观察方向，它只是保证物体不会因为缺少直接光照而完全变成黑色。

设光源颜色为 $\mathbf{C}_{light}$，环境光强度系数为 $k_a$，则环境光分量为：

$$
\mathbf{C}_{ambient} = k_a \mathbf{C}_{light}
$$

将环境光与物体颜色 $\mathbf{C}_{object}$ 逐分量相乘，就得到物体在该分量下的颜色：

$$
\mathbf{C}_{result} = \mathbf{C}_{ambient} \odot \mathbf{C}_{object}
$$

对应到 GLSL：

```glsl
float ambientStrength = 0.1;
vec3 ambient = ambientStrength * lightColor;

vec3 result = ambient * objectColor;
FragColor = vec4(result, 1.0);
```

此时物体整体较暗，但不会完全看不见。需要说明的是，场景中用于标示光源位置的光源立方体通常使用另一个着色器绘制，因此它不会受到这个光照计算的影响，看起来始终是亮的。

![仅应用环境光的效果](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Ambient.png)
_只添加环境光时，立方体整体较暗但仍保留基础亮度_

### Diffuse Lighting

环境光本身不会产生明显的明暗变化，而漫反射则能显著增强物体的立体感。漫反射的强度取决于表面法线与光线方向之间的夹角：表面越正对光源，接收到的光越多；表面越偏离光源，接收到的光越少。

![漫反射光照的几何关系](/assets/img/post/LearnOpenGL-Basics-BasicLighting-DiffuseLight.png)
_光线与表面法线之间的夹角决定了漫反射强度_

计算漫反射需要两个方向向量：

* **法线向量 $\mathbf{N}$**：垂直于表面、指向物体外侧的单位向量。
* **光照方向 $\mathbf{L}$**：从当前片段指向光源的单位向量。

对于单位向量，点积等于两者夹角的余弦：

$$
\mathbf{N} \cdot \mathbf{L} = \cos\theta
$$

当表面正对光源时，$\mathbf{N}$ 与 $\mathbf{L}$ 方向接近，点积接近 $1$；当两者垂直时，点积为 $0$；当表面背向光源时，点积为负值。负的光照没有明确定义，因此需要把点积截断到 $0$：

$$
d = \max(\mathbf{N} \cdot \mathbf{L}, 0)
$$

漫反射分量为：

$$
\mathbf{C}_{diffuse} = d \mathbf{C}_{light}
$$

对应的 GLSL 计算如下：

```glsl
vec3 norm = normalize(Normal);
vec3 lightDir = normalize(lightPos - FragPos);

float diff = max(dot(norm, lightDir), 0.0);
vec3 diffuse = diff * lightColor;
```

这里的 `FragPos` 是片段的世界空间位置，`lightPos` 是光源的世界空间位置。由于 `lightPos - FragPos` 得到的是从片段指向光源的方向，后续所有光照计算都应沿用这一方向约定。

> 光照计算通常只关心方向，不关心向量长度。点积只有在两个向量都是单位向量时才等于夹角余弦，因此法线和光照方向在使用前都必须归一化。忘记归一化是光照实现中最常见的错误之一。
{: .prompt-tip }

#### Normal vectors

法线是垂直于表面的单位向量。顶点本身只是空间中的一个点，没有自己的表面，因此顶点法线通常由它周围的面共同确定。对于立方体这样的简单几何体，可以直接把每个面的法线写入顶点数据。

加入法线后，每个顶点包含位置和法线共 6 个浮点数。顶点属性指针的步长（stride）也要相应修改：

```cpp
glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, 6 * sizeof(float), (void*)0);
glEnableVertexAttribArray(0);
```

光源立方体与物体共用同一个 VAO，但光源着色器并不需要法线。由于顶点数据已经上传到 GPU，继续复用这份数据通常比为光源单独创建 VBO 更高效。

顶点着色器需要把世界空间位置和法线传递给片段着色器。下面先原样传递法线，稍后再说明如何把它正确变换到世界空间：

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;

out vec3 FragPos;
out vec3 Normal;

uniform mat4 model;
uniform mat4 view;
uniform mat4 projection;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
    FragPos = vec3(model * vec4(aPos, 1.0));
    Normal = aNormal;
}
```

`FragPos` 由三个顶点的世界空间位置插值得到，因此它在片段着色器中表示当前片段的世界空间位置。片段着色器中声明对应的输入变量，并添加光源位置 uniform：

```glsl
in vec3 FragPos;
in vec3 Normal;

uniform vec3 lightPos;
```

在渲染循环中更新该 uniform：

```cpp
lightingShader.setVec3("lightPos", lightPos);
```

如果光源位置不随时间变化，也可以在初始化阶段设置一次。

将环境光和漫反射相加，再乘以物体颜色：

```glsl
vec3 result = (ambient + diffuse) * objectColor;
FragColor = vec4(result, 1.0);
```

![应用漫反射后的效果](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Diffuse.png)
_加入漫反射后，立方体重新呈现出清晰的立体形状_

#### Transforming normal vectors

在上面的顶点着色器中，法线被直接传递到片段着色器，没有做任何变换。但光照计算是在世界空间中进行的，法线也应当转换到世界空间。问题在于，法线不能像顶点位置那样简单地乘以模型矩阵。

首先，法线是方向向量，不是位置，因此平移不应该影响它。其次，如果模型矩阵包含非均匀缩放，直接用模型矩阵左上角的 $3 \times 3$ 部分变换法线，变换后的法线通常不再垂直于变换后的表面：

![非均匀缩放对法线的影响](/assets/img/post/LearnOpenGL-Basics-BasicLighting-NormalTransformation.png)
_非均匀缩放会破坏法线与表面的垂直关系_

设表面某点的切向量为 $\mathbf{t}$，法向量为 $\mathbf{n}$，则二者满足 $\mathbf{n}^T \mathbf{t} = 0$。模型矩阵 $\mathbf{M}$ 将切向量变换为 $\mathbf{t}' = \mathbf{M}\mathbf{t}$。若希望变换后的法线 $\mathbf{n}'$ 仍然满足 $\mathbf{n}'^T \mathbf{t}' = 0$，可以令：

$$
\mathbf{n}' = \left(\mathbf{M}^{-1}\right)^T \mathbf{n}
$$

代入验证：

$$
\mathbf{n}'^T \mathbf{t}'
= \mathbf{n}^T \mathbf{M}^{-1} \mathbf{M} \mathbf{t}
= \mathbf{n}^T \mathbf{t}
= 0
$$

因此，法线应使用模型矩阵左上角 $3 \times 3$ 部分的**逆转置**进行变换。这个矩阵称为**法线矩阵（normal matrix）**：

$$
\mathbf{M}_{normal}
= \left(\mathbf{M}_{model}^{-1}\right)^T
$$

在 GLSL 中可以直接计算：

```glsl
Normal = mat3(transpose(inverse(model))) * aNormal;
```

这里的 `mat3(...)` 会丢弃平移部分，只保留与方向相关的 $3 \times 3$ 线性部分。对于只包含旋转和均匀缩放的模型矩阵，缩放只会改变法线长度而不会改变方向，变换后重新归一化即可；但一旦存在非均匀缩放，就必须使用法线矩阵，否则光照方向会出现明显偏差。

> 在着色器中求逆矩阵的代价较高，而且每个顶点都要执行一次。实际项目中，如果模型矩阵在一次绘制期间保持不变，通常会在 CPU 端计算法线矩阵，再通过 uniform 传入着色器。
{: .prompt-tip }

无论使用哪种方式变换法线，插值后的法线长度通常都不再是 $1$，因此片段着色器中仍需再次归一化。

### Specular Lighting

镜面反射用于近似光滑表面上的高光。它同样依赖光源方向和表面法线，但还额外依赖观察方向。可以把物体表面想象成一面镜子：当观察方向与光线经表面反射后的方向接近时，就能看到较强的高光。

![镜面反射的几何关系](/assets/img/post/LearnOpenGL-Basics-BasicLighting-SpecularTheory.png)
_反射方向与观察方向越接近，镜面高光越强_

Phong 模型先将入射光方向关于法线反射，得到反射方向 $\mathbf{R}$，再比较反射方向与视线方向 $\mathbf{V}$ 的夹角。夹角越小，高光越强。视线方向可以由相机位置减去片段位置得到：

```glsl
uniform vec3 viewPos;

vec3 viewDir = normalize(viewPos - FragPos);
vec3 reflectDir = reflect(-lightDir, norm);
```

需要特别注意 `reflect` 的符号。GLSL 的 `reflect(I, N)` 要求入射方向 `I` 指向表面，而前面计算的 `lightDir` 是从片段指向光源，方向正好相反，因此传入 `-lightDir`。第二个参数必须是归一化后的法线。

镜面反射强度可以用下式计算：

$$
s = \left[\max(\mathbf{V} \cdot \mathbf{R}, 0)\right]^{\alpha}
$$

其中 $\alpha$ 是光泽度指数（shininess）。$\alpha$ 越大，高光越集中、范围越小；$\alpha$ 越小，高光越宽、越分散。再乘以镜面反射强度系数 $k_s$ 和光源颜色，得到镜面反射分量：

$$
\mathbf{C}_{specular}
= k_s s \mathbf{C}_{light}
$$

对应的 GLSL 代码：

```glsl
float specularStrength = 0.5;

vec3 viewDir = normalize(viewPos - FragPos);
vec3 reflectDir = reflect(-lightDir, norm);

float spec = pow(max(dot(viewDir, reflectDir), 0.0), 32.0);
vec3 specular = specularStrength * spec * lightColor;
```

`specularStrength` 控制高光的整体强度。示例中取 `0.5`，避免高光过于刺眼；光泽度指数取 `32.0`，可以得到大小适中的高光。下图展示了不同光泽度指数对高光范围的影响：

![不同光泽度指数下的高光](/assets/img/post/LearnOpenGL-Basics-BasicLighting-SpecularShininess.png)
_光泽度指数越大，高光越集中_

最后将三个分量相加，再乘以物体颜色：

```glsl
vec3 result = (ambient + diffuse + specular) * objectColor;
FragColor = vec4(result, 1.0);
```

在这个简化模型中，镜面反射项也会乘以物体颜色，因此高光颜色会受到物体颜色的影响。实际渲染中，高光颜色往往更接近光源颜色，后续关于材质的章节会用更灵活的参数分别控制环境光、漫反射和镜面反射的颜色与强度。

![应用完整 Phong 光照后的效果](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Specular.png)
_完整 Phong 光照模型下的立方体_

### Putting it together

将三个分量组合后，Phong 光照模型可以写成：

$$
\mathbf{C}_{result}
=
\left(
\mathbf{C}_{ambient}
+ \mathbf{C}_{diffuse}
+ \mathbf{C}_{specular}
\right)
\odot \mathbf{C}_{object}
$$

其中：

$$
\mathbf{C}_{ambient} = k_a \mathbf{C}_{light}
$$

$$
\mathbf{C}_{diffuse} = \max(\mathbf{N} \cdot \mathbf{L}, 0) \mathbf{C}_{light}
$$

$$
\mathbf{C}_{specular}
= k_s \left[\max(\mathbf{V} \cdot \mathbf{R}, 0)\right]^{\alpha} \mathbf{C}_{light}
$$

下面是完整的顶点着色器。它负责把顶点变换到裁剪空间，并将世界空间位置和经法线矩阵变换后的法线传给片段着色器：

```glsl
#version 330 core
layout (location = 0) in vec3 aPos;
layout (location = 1) in vec3 aNormal;

out vec3 FragPos;
out vec3 Normal;

uniform mat4 model;
uniform mat4 view;
uniform mat4 projection;

void main()
{
    gl_Position = projection * view * model * vec4(aPos, 1.0);
    FragPos = vec3(model * vec4(aPos, 1.0));
    Normal = mat3(transpose(inverse(model))) * aNormal;
}
```

片段着色器在每个片段上计算环境光、漫反射和镜面反射：

```glsl
#version 330 core
out vec4 FragColor;

in vec3 FragPos;
in vec3 Normal;

uniform vec3 lightPos;
uniform vec3 viewPos;
uniform vec3 lightColor;
uniform vec3 objectColor;

void main()
{
    float ambientStrength = 0.1;
    float specularStrength = 0.5;

    vec3 norm = normalize(Normal);
    vec3 lightDir = normalize(lightPos - FragPos);
    vec3 viewDir = normalize(viewPos - FragPos);
    vec3 reflectDir = reflect(-lightDir, norm);

    vec3 ambient = ambientStrength * lightColor;

    float diff = max(dot(norm, lightDir), 0.0);
    vec3 diffuse = diff * lightColor;

    float spec = pow(max(dot(viewDir, reflectDir), 0.0), 32.0);
    vec3 specular = specularStrength * spec * lightColor;

    vec3 result = (ambient + diffuse + specular) * objectColor;
    FragColor = vec4(result, 1.0);
}
```

渲染时需要设置以下 uniform：

```cpp
lightingShader.setVec3("lightPos", lightPos);
lightingShader.setVec3("viewPos", camera.Position);
```

此示例假定 `lightPos`、`viewPos` 和 `FragPos` 都处于世界空间，法线也已变换到世界空间。光照在片段着色器中进行，因此位置和法线会在光栅化时插值，并针对每个片段单独计算。

> 本文选择在世界空间中计算光照，这样更直观。也可以在视图空间中计算：此时观察者始终位于原点，`viewPos` 恒为 `(0, 0, 0)`，但片段位置、光源位置和法线都要先用视图矩阵变换，法线矩阵也应改为模型视图矩阵左上角 $3 \times 3$ 部分的逆转置。
{: .prompt-tip }

场景中用于标示光源位置的小立方体只是一个普通几何体。它使用单独的光源着色器绘制，通常输出固定的亮色，以方便观察光源位置；它本身不会自动照亮其他物体，也不参与上述光照计算。真正的光照仍然由物体着色器根据 `lightPos` 计算。

> 本示例尚未考虑点光源随距离衰减。若要模拟衰减，需要根据光源与片段之间的距离，额外缩放漫反射和镜面反射项。
{: .prompt-info }

上面的片段着色器实现的是 Phong 镜面反射。接下来介绍 Blinn-Phong 模型，它只修改镜面反射项，就能避免低光泽度下的高光截断问题。

## Blinn-Phong

Phong 模型的镜面反射项在某些条件下会出现明显缺陷，尤其是光泽度指数较低、高光范围较大时。下图展示了光泽度指数为 `1.0` 的平面上出现的 Phong 高光：

![低光泽度指数下的 Phong 镜面反射](/assets/img/post/LearnOpenGL-Basics-BasicLighting-PhongLimit.png)
_光泽度指数较低时，Phong 高光在边缘处被突然截断_

可以看到，高光区域在边缘处被直接切断。原因在于 Phong 模型比较的是视线方向 $\mathbf{V}$ 与反射方向 $\mathbf{R}$ 的夹角。当夹角超过 $90^\circ$ 时，二者的点积变为负值，经过 `max(..., 0.0)` 后会被截断为 $0$，镜面反射贡献随之突然消失。

对于漫反射，这种截断是合理的：当法线与光照方向的夹角超过 $90^\circ$ 时，光源已经位于表面下方，漫反射贡献本来就应当为 $0$。但镜面反射衡量的并不是法线与光照方向的夹角，而是视线与反射方向的夹角。即使光源位于表面上方，视线与反射方向的夹角仍然可能超过 $90^\circ$：

![Phong 反射向量夹角超过 90 度](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Over90.png)
_左：夹角小于 $90^\circ$；右：夹角大于 $90^\circ$，镜面反射被截断_

当光泽度指数较高时，高光范围很小，这种截断通常不易察觉；但当光泽度指数较低时，高光范围很大，边缘处就会出现明显的不连续。

1977 年，James F. Blinn 提出了 Blinn-Phong 光照模型。它保留 Phong 模型的环境光和漫反射项，只改变镜面反射项的计算方式。Blinn-Phong 不再显式计算反射向量，而是引入**半程向量（halfway vector）** $\mathbf{H}$，即光照方向与视线方向角平分线上的单位向量（其中 $\mathbf{L}$ 和 $\mathbf{V}$ 均为单位向量）：

$$
\mathbf{H}
= \frac{\mathbf{L} + \mathbf{V}}
{\left\lVert \mathbf{L} + \mathbf{V} \right\rVert}
$$

然后使用表面法线与半程向量的点积代替视线与反射方向的点积：

$$
s = \left[\max(\mathbf{N} \cdot \mathbf{H}, 0)\right]^{\alpha}
$$

![Blinn-Phong 的半程向量](/assets/img/post/LearnOpenGL-Basics-BasicLighting-HalfwayVector.png)
_半程向量位于光照方向与视线方向的角平分线上_

当视线方向与反射方向完全一致时，半程向量正好与法线重合。视线方向越接近反射方向，半程向量越接近法线，高光越强。由于半程向量始终位于光照方向和视线方向之间，只要光源和观察者都位于表面上方，它与法线的夹角就不会超过 $90^\circ$，因此不会出现 Phong 模型中的高光截断。

对应到 GLSL：

```glsl
vec3 lightDir = normalize(lightPos - FragPos);
vec3 viewDir = normalize(viewPos - FragPos);
vec3 halfwayDir = normalize(lightDir + viewDir);

float spec = pow(max(dot(norm, halfwayDir), 0.0), shininess);
vec3 specular = specularStrength * spec * lightColor;
```

除了镜面反射项之外，Blinn-Phong 与 Phong 的其他部分完全相同。下图比较了两者在光泽度指数为 `0.5` 时的高光区域：

![低光泽度指数下 Phong 与 Blinn-Phong 的对比](/assets/img/post/LearnOpenGL-Basics-BasicLighting-PhongVsBlinnPhongLow.png)
_低光泽度指数下，Phong 高光边缘被截断，而 Blinn-Phong 的过渡更自然_

需要注意的是，半程向量与法线的夹角通常小于视线与反射方向的夹角。因此，在相同光泽度指数下，Blinn-Phong 的高光通常更宽、更柔和。如果希望得到与 Phong 相近的高光大小，通常需要把 Blinn-Phong 的光泽度指数设置为 Phong 的 2 到 4 倍，使高光重新收窄。下图是 Phong 指数为 `8.0`、Blinn-Phong 指数为 `32.0` 时的对比，可以看到增大指数后 Blinn-Phong 的高光更锐利：

![Phong 与 Blinn-Phong 的对比](/assets/img/post/LearnOpenGL-Basics-BasicLighting-PhongVsBlinnPhong.png)
_Phong 指数 8.0 与 Blinn-Phong 指数 32.0 的对比_

Blinn-Phong 也是 OpenGL 早期固定功能管线所使用的光照模型。下面的片段着色器片段展示了如何在两种模型之间切换，其中 `blinn` 是一个布尔 uniform，用于在运行时选择镜面反射模型：

```glsl
float spec = 0.0;
if (blinn)
{
    vec3 halfwayDir = normalize(lightDir + viewDir);
    spec = pow(max(dot(norm, halfwayDir), 0.0), 16.0);
}
else
{
    vec3 reflectDir = reflect(-lightDir, norm);
    spec = pow(max(dot(viewDir, reflectDir), 0.0), 8.0);
}

vec3 specular = specularStrength * spec * lightColor;
```

实际使用时，可以根据场景需要选择其中一种模型。Blinn-Phong 在低光泽度下通常更稳定，也更接近真实的高光表现；Phong 模型则更直观地体现了镜面反射的几何含义。

## Gouraud shading and Phong shading

光照计算发生的位置也会影响最终效果。早期硬件性能有限时，开发者常在顶点着色器中计算 Phong 光照模型，再把顶点颜色插值到片段。这种做法称为 **Gouraud 着色（Gouraud shading）**。它的计算量较小，因为顶点数量通常远少于片段数量；但高光等局部细节可能完全落在顶点之间，插值结果无法正确呈现这些细节：

![Gouraud 着色效果](/assets/img/post/LearnOpenGL-Basics-BasicLighting-Gouraud.png)
_在顶点着色器中计算光照时，立方体表面会出现明显的插值痕迹_

如果在片段着色器中对插值后的法线和位置逐片段计算光照，则称为 **逐片段着色**。当 Phong 光照模型在片段着色器中实现时，通常也称为 **Phong 着色（Phong shading）**，它能得到更加平滑的光照结果。

需要注意，**Phong 光照模型**描述的是如何计算光照，而 **Phong 着色**描述的是在哪个阶段进行插值和光照计算。两者相关，但并不是同一个概念：Gouraud 着色同样可以使用 Phong 光照模型，只是计算发生在顶点阶段。Blinn-Phong 与 Phong 的区别则在于镜面反射项的计算方式，而不是光照计算的阶段；Blinn-Phong 同样可以在顶点着色器或片段着色器中实现。

## References
>
> * [Basic Lighting --- LearnOpenGL](https://learnopengl.com/Lighting/Basic-Lighting)
> * [Advanced Lighting --- LearnOpenGL](https://learnopengl.com/Advanced-Lighting/Advanced-Lighting)
> * [The Normal Matrix --- Lighthouse3D](https://www.lighthouse3d.com/tutorials/glsl-tutorial/the-normal-matrix/)
