import type { DishView } from '@madplan/contracts';
import { DishIcon } from './DishIcon.tsx';
import { glutenLabel } from './format.ts';

export function DishDetail({ dish, onBack }: { dish: DishView; onBack: () => void }) {
  return (
    <main className="mp">
      <button className="mp-link mp-back" onClick={onBack}>
        Tilbage til ugen
      </button>
      <DishIcon icon={dish.icon} />
      <h1 className="mp-week">{dish.name}</h1>
      <p className="mp-sub">
        {dish.servings} portioner, {dish.minutes} min
        {dish.averageScore !== undefined && <>. I har givet den {dish.averageScore} ud af 10.</>}
      </p>

      <h2 className="mp-h2">Ingredienser</h2>
      <ul className="mp-ingredients">
        {dish.ingredients.map((i, idx) => (
          <li key={`${i.name}-${idx}`}>
            <span>
              {i.quantity} {i.unit} {i.name}
              {i.product && <span className="mp-dish-meta"> ({i.product.name})</span>}
            </span>
            {i.product && (
              <span className={`mp-gluten mp-gluten-${i.product.gluten}`}>{glutenLabel[i.product.gluten]}</span>
            )}
          </li>
        ))}
      </ul>

      <h2 className="mp-h2">Sådan gør du</h2>
      <ol className="mp-steps">
        {dish.steps.map((s, idx) => (
          <li key={idx}>{s}</li>
        ))}
      </ol>

      <p className="mp-sub" style={{ marginTop: 28 }}>
        Vil I ændre retten? Skriv det til Claude i chatten, fx "byt kikærterne ud med linser".
      </p>
    </main>
  );
}
